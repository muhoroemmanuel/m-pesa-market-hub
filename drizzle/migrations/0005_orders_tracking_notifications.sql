CREATE TABLE public.orders (
  id text PRIMARY KEY DEFAULT ('SK-' || upper(substr(md5(random()::text),1,6))),
  customer_id uuid NOT NULL,
  customer_name text NOT NULL,
  phone text NOT NULL,
  location text NOT NULL,
  total integer NOT NULL,
  delivery_fee integer NOT NULL DEFAULT 200,
  status text NOT NULL DEFAULT 'paid',
  receipt text NOT NULL DEFAULT '',
  rider_name text,
  rider_phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id text NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id text NOT NULL,
  seller_id text NOT NULL REFERENCES public.sellers(id),
  name text NOT NULL,
  price integer NOT NULL,
  qty integer NOT NULL,
  ready boolean NOT NULL DEFAULT false
);
CREATE TABLE public.order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id text NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  order_id text REFERENCES public.orders(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.order_items(order_id);
CREATE INDEX ON public.order_items(seller_id);
CREATE INDEX ON public.orders(customer_id);
CREATE INDEX ON public.notifications(user_id);

GRANT SELECT ON public.orders, public.order_items, public.order_status_history TO authenticated;
GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT ALL ON public.orders, public.order_items, public.order_status_history, public.notifications TO service_role;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_view_order(_order_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM orders o WHERE o.id = _order_id AND o.customer_id = auth.uid())
  OR EXISTS (SELECT 1 FROM order_items i JOIN sellers s ON s.id = i.seller_id WHERE i.order_id = _order_id AND s.owner_user_id = auth.uid())
  OR has_role(auth.uid(), 'admin')
$$;

CREATE POLICY "View permitted orders" ON public.orders FOR SELECT TO authenticated USING (public.can_view_order(id));
CREATE POLICY "View permitted order history" ON public.order_status_history FOR SELECT TO authenticated USING (public.can_view_order(order_id));
CREATE POLICY "Customers, own sellers and admins view items" ON public.order_items FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.customer_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.sellers s WHERE s.id = seller_id AND s.owner_user_id = auth.uid())
  OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Users read own notifications" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users mark own notifications read" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.place_order(p_customer_name text, p_phone text, p_location text, p_receipt text, p_items jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order text;
  v_total integer := 0;
  v_item jsonb;
  v_p record;
  v_qty integer;
  v_owner record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sign in to place an order'; END IF;
  IF p_phone !~ '^2547[0-9]{8}$' THEN RAISE EXCEPTION 'Invalid phone'; END IF;
  IF length(trim(p_customer_name)) < 1 OR length(trim(p_location)) < 3 THEN RAISE EXCEPTION 'Missing details'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Cart is empty'; END IF;

  INSERT INTO orders(customer_id, customer_name, phone, location, total, receipt)
  VALUES (v_uid, trim(p_customer_name), p_phone, trim(p_location), 0, coalesce(p_receipt,''))
  RETURNING id INTO v_order;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'qty')::int;
    IF v_qty IS NULL OR v_qty < 1 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;
    SELECT p.* INTO v_p FROM products p JOIN sellers s ON s.id = p.seller_id AND s.approved
      WHERE p.id = v_item->>'productId' FOR UPDATE OF p;
    IF NOT FOUND THEN RAISE EXCEPTION 'A product is no longer available'; END IF;
    IF v_p.stock < v_qty THEN RAISE EXCEPTION 'Only % left of %', v_p.stock, v_p.name; END IF;
    UPDATE products SET stock = stock - v_qty WHERE id = v_p.id;
    INSERT INTO order_items(order_id, product_id, seller_id, name, price, qty) VALUES (v_order, v_p.id, v_p.seller_id, v_p.name, v_p.price, v_qty);
    v_total := v_total + v_p.price * v_qty;
  END LOOP;

  UPDATE orders SET total = v_total + delivery_fee WHERE id = v_order;
  INSERT INTO order_status_history(order_id, status) VALUES (v_order, 'paid');

  FOR v_owner IN SELECT DISTINCT s.owner_user_id, string_agg(i.qty || '× ' || i.name, ', ') AS lines
    FROM order_items i JOIN sellers s ON s.id = i.seller_id
    WHERE i.order_id = v_order AND s.owner_user_id IS NOT NULL GROUP BY s.owner_user_id LOOP
    INSERT INTO notifications(user_id, order_id, title, body)
    VALUES (v_owner.owner_user_id, v_order, 'New order ' || v_order, v_owner.lines || ' — deliver to ' || trim(p_location));
  END LOOP;
  RETURN v_order;
END $$;

CREATE OR REPLACE FUNCTION public.mark_order_items_ready(p_order_id text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count int;
BEGIN
  UPDATE order_items i SET ready = true FROM sellers s
   WHERE i.order_id = p_order_id AND s.id = i.seller_id AND s.owner_user_id = auth.uid();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RAISE EXCEPTION 'No items of yours in this order'; END IF;
  IF NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = p_order_id AND NOT ready)
     AND EXISTS (SELECT 1 FROM orders WHERE id = p_order_id AND status = 'paid') THEN
    UPDATE orders SET status = 'ready', updated_at = now() WHERE id = p_order_id;
    INSERT INTO order_status_history(order_id, status) VALUES (p_order_id, 'ready');
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.place_order(text,text,text,text,jsonb) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.mark_order_items_ready(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.place_order(text,text,text,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_order_items_ready(text) TO authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;