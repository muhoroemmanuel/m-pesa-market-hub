ALTER TABLE public.orders
  ADD COLUMN address_area text NOT NULL DEFAULT '',
  ADD COLUMN address_street text NOT NULL DEFAULT '',
  ADD COLUMN address_building text NOT NULL DEFAULT '',
  ADD COLUMN address_landmark text NOT NULL DEFAULT '',
  ADD COLUMN delivery_lat double precision,
  ADD COLUMN delivery_lng double precision;
ALTER TABLE public.sellers ADD COLUMN pickup_lat double precision, ADD COLUMN pickup_lng double precision;

-- private: no grants to app roles; read only through functions
CREATE TABLE public.delivery_codes (
  order_id text PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  code text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.delivery_codes TO service_role;
ALTER TABLE public.delivery_codes ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.rider_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL,
  order_id text NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  amount integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.rider_payouts TO authenticated;
GRANT ALL ON public.rider_payouts TO service_role;
ALTER TABLE public.rider_payouts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Riders read own payouts, admins all" ON public.rider_payouts FOR SELECT TO authenticated
  USING (rider_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.place_order_v2(p_customer_name text, p_phone text, p_area text, p_street text, p_building text, p_landmark text, p_lat double precision, p_lng double precision, p_receipt text, p_items jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_order text; v_loc text;
BEGIN
  IF length(trim(coalesce(p_area,''))) < 2 OR length(trim(coalesce(p_street,''))) < 2 THEN RAISE EXCEPTION 'Enter your area and street or estate'; END IF;
  IF (p_lat IS NULL) <> (p_lng IS NULL) OR (p_lat IS NOT NULL AND (abs(p_lat) > 90 OR abs(p_lng) > 180)) THEN RAISE EXCEPTION 'Invalid map pin'; END IF;
  v_loc := concat_ws(', ', nullif(trim(p_building),''), trim(p_street), trim(p_area));
  IF length(trim(coalesce(p_landmark,''))) > 0 THEN v_loc := v_loc || ' (' || trim(p_landmark) || ')'; END IF;
  v_order := place_order(p_customer_name, p_phone, v_loc, p_receipt, p_items);
  UPDATE orders SET address_area = trim(p_area), address_street = trim(p_street), address_building = trim(coalesce(p_building,'')),
    address_landmark = trim(coalesce(p_landmark,'')), delivery_lat = p_lat, delivery_lng = p_lng WHERE id = v_order;
  RETURN v_order;
END $$;

CREATE OR REPLACE FUNCTION public.advance_delivery(p_order_id text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders%ROWTYPE; v_next text; v_label text;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR o.rider_id IS DISTINCT FROM auth.uid() OR NOT is_active_rider(auth.uid()) THEN
    RAISE EXCEPTION 'This delivery is not assigned to you'; END IF;
  IF o.status = 'on_the_way' THEN RAISE EXCEPTION 'Enter the customer''s delivery code to finish'; END IF;
  v_next := CASE o.status WHEN 'ready' THEN 'picked_up' WHEN 'picked_up' THEN 'on_the_way' END;
  IF v_next IS NULL THEN RAISE EXCEPTION 'Order cannot move forward from %', o.status; END IF;
  v_label := CASE v_next WHEN 'picked_up' THEN 'picked up' ELSE 'on the way' END;
  UPDATE orders SET status = v_next, updated_at = now() WHERE id = p_order_id;
  INSERT INTO order_status_history(order_id, status) VALUES (p_order_id, v_next);
  IF v_next = 'on_the_way' THEN
    INSERT INTO delivery_codes(order_id, code) VALUES (p_order_id, lpad((floor(random() * 10000))::int::text, 4, '0'))
    ON CONFLICT (order_id) DO UPDATE SET code = EXCLUDED.code, attempts = 0, created_at = now();
  END IF;
  INSERT INTO notifications(user_id, order_id, title, body)
  VALUES (o.customer_id, p_order_id, 'Order ' || p_order_id || ' ' || v_label,
    o.rider_name || ' marked your order ' || v_label || '.' || CASE WHEN v_next = 'on_the_way' THEN ' Open your order to see the delivery code.' ELSE '' END);
  RETURN v_next;
END $$;

CREATE OR REPLACE FUNCTION public.confirm_delivery(p_order_id text, p_code text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders%ROWTYPE; c delivery_codes%ROWTYPE;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR o.rider_id IS DISTINCT FROM auth.uid() OR NOT is_active_rider(auth.uid()) THEN
    RAISE EXCEPTION 'This delivery is not assigned to you'; END IF;
  IF o.status <> 'on_the_way' THEN RAISE EXCEPTION 'Order is not on the way'; END IF;
  SELECT * INTO c FROM delivery_codes WHERE order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No delivery code for this order'; END IF;
  IF c.attempts >= 5 THEN RAISE EXCEPTION 'Too many wrong codes. Ask an admin to help finish this delivery'; END IF;
  IF trim(coalesce(p_code,'')) <> c.code THEN
    UPDATE delivery_codes SET attempts = attempts + 1 WHERE order_id = p_order_id;
    RETURN; -- caller checks result via delivery_attempts_left
  END IF;
  UPDATE orders SET status = 'delivered', updated_at = now() WHERE id = p_order_id;
  INSERT INTO order_status_history(order_id, status) VALUES (p_order_id, 'delivered');
  INSERT INTO rider_payouts(rider_id, order_id, amount) VALUES (auth.uid(), p_order_id, 150) ON CONFLICT (order_id) DO NOTHING;
  INSERT INTO notifications(user_id, order_id, title, body)
  VALUES (o.customer_id, p_order_id, 'Order ' || p_order_id || ' delivered', 'Thanks for shopping with Soko!');
  PERFORM _dispatch_to_rider(auth.uid());
END $$;

CREATE OR REPLACE FUNCTION public.get_delivery_code(p_order_id text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.code FROM delivery_codes c JOIN orders o ON o.id = c.order_id
  WHERE c.order_id = p_order_id AND o.customer_id = auth.uid() AND o.status = 'on_the_way'
$$;

CREATE OR REPLACE FUNCTION public.get_order_pickups(p_order_id text)
RETURNS TABLE(seller_id text, name text, location text, phone text, lat double precision, lng double precision)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT s.id, s.name, s.location, s.phone, s.pickup_lat, s.pickup_lng
  FROM order_items i JOIN sellers s ON s.id = i.seller_id
  WHERE i.order_id = p_order_id AND can_view_order(p_order_id)
  ORDER BY s.name
$$;

REVOKE EXECUTE ON FUNCTION public.place_order_v2(text,text,text,text,text,text,double precision,double precision,text,jsonb) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.confirm_delivery(text,text) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.get_delivery_code(text) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.get_order_pickups(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.place_order_v2(text,text,text,text,text,text,double precision,double precision,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_delivery(text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_delivery_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_order_pickups(text) TO authenticated;