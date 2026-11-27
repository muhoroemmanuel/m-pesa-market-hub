CREATE TABLE public.riders (
  user_id uuid PRIMARY KEY,
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  zone text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  is_available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.riders TO authenticated;
GRANT ALL ON public.riders TO service_role;
ALTER TABLE public.riders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Riders read own entry, admins read all" ON public.riders FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.orders ADD COLUMN rider_id uuid;
CREATE INDEX orders_rider_id_idx ON public.orders(rider_id);
CREATE INDEX orders_status_idx ON public.orders(status);

CREATE OR REPLACE FUNCTION public.is_active_rider(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT has_role(_uid, 'delivery') AND EXISTS (SELECT 1 FROM riders WHERE user_id = _uid AND is_active)
$$;

CREATE OR REPLACE FUNCTION public.can_view_order(_order_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM orders o WHERE o.id = _order_id AND o.customer_id = auth.uid())
  OR EXISTS (SELECT 1 FROM order_items i JOIN sellers s ON s.id = i.seller_id WHERE i.order_id = _order_id AND s.owner_user_id = auth.uid())
  OR has_role(auth.uid(), 'admin')
  OR (is_active_rider(auth.uid()) AND EXISTS (SELECT 1 FROM orders o WHERE o.id = _order_id
        AND (o.rider_id = auth.uid() OR (o.status = 'ready' AND o.rider_id IS NULL))))
$$;

CREATE POLICY "Riders view delivery items" ON public.order_items FOR SELECT TO authenticated
  USING (public.is_active_rider(auth.uid()) AND public.can_view_order(order_id));

-- internal: assign order to rider, log + notify
CREATE OR REPLACE FUNCTION public._assign_order(p_order_id text, p_rider uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r riders%ROWTYPE; v_customer uuid;
BEGIN
  SELECT * INTO r FROM riders WHERE user_id = p_rider AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rider is not active'; END IF;
  UPDATE orders SET rider_id = r.user_id, rider_name = r.name, rider_phone = r.phone, updated_at = now()
   WHERE id = p_order_id RETURNING customer_id INTO v_customer;
  INSERT INTO notifications(user_id, order_id, title, body)
  VALUES (v_customer, p_order_id, 'Rider assigned to ' || p_order_id, r.name || ' will deliver your order.');
  INSERT INTO notifications(user_id, order_id, title, body)
  VALUES (r.user_id, p_order_id, 'New delivery ' || p_order_id, 'You have been assigned a delivery.');
END $$;

-- internal: free = active, available, delivery role, no active order
CREATE OR REPLACE FUNCTION public._rider_is_free(p_rider uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM riders r WHERE r.user_id = p_rider AND r.is_active AND r.is_available AND has_role(r.user_id, 'delivery'))
     AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.rider_id = p_rider AND o.status IN ('ready','picked_up','on_the_way'))
$$;

CREATE OR REPLACE FUNCTION public._next_free_rider()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.user_id FROM riders r
   WHERE _rider_is_free(r.user_id)
   ORDER BY (SELECT count(*) FROM orders o WHERE o.rider_id = r.user_id AND o.status = 'delivered' AND o.updated_at >= date_trunc('day', now())), r.created_at
   LIMIT 1
$$;

-- give a free rider the oldest waiting order
CREATE OR REPLACE FUNCTION public._dispatch_to_rider(p_rider uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_order text;
BEGIN
  IF NOT _rider_is_free(p_rider) THEN RETURN; END IF;
  SELECT id INTO v_order FROM orders WHERE status = 'ready' AND rider_id IS NULL ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF v_order IS NOT NULL THEN PERFORM _assign_order(v_order, p_rider); END IF;
END $$;

-- trigger: when an order becomes ready, auto-assign
CREATE OR REPLACE FUNCTION public._auto_dispatch_ready()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_rider uuid;
BEGIN
  v_rider := _next_free_rider();
  IF v_rider IS NOT NULL THEN PERFORM _assign_order(NEW.id, v_rider); END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER orders_auto_dispatch AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.status = 'ready' AND OLD.status IS DISTINCT FROM 'ready' AND NEW.rider_id IS NULL)
  EXECUTE FUNCTION public._auto_dispatch_ready();

CREATE OR REPLACE FUNCTION public.claim_order(p_order_id text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_active_rider(auth.uid()) THEN RAISE EXCEPTION 'Only active riders can claim orders'; END IF;
  IF NOT _rider_is_free(auth.uid()) THEN RAISE EXCEPTION 'Finish your current delivery (or go available) first'; END IF;
  PERFORM 1 FROM orders WHERE id = p_order_id AND status = 'ready' AND rider_id IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This order was already taken'; END IF;
  PERFORM _assign_order(p_order_id, auth.uid());
END $$;

CREATE OR REPLACE FUNCTION public.advance_delivery(p_order_id text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders%ROWTYPE; v_next text; v_label text;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR o.rider_id IS DISTINCT FROM auth.uid() OR NOT is_active_rider(auth.uid()) THEN
    RAISE EXCEPTION 'This delivery is not assigned to you'; END IF;
  v_next := CASE o.status WHEN 'ready' THEN 'picked_up' WHEN 'picked_up' THEN 'on_the_way' WHEN 'on_the_way' THEN 'delivered' END;
  IF v_next IS NULL THEN RAISE EXCEPTION 'Order cannot move forward from %', o.status; END IF;
  v_label := CASE v_next WHEN 'picked_up' THEN 'picked up' WHEN 'on_the_way' THEN 'on the way' ELSE 'delivered' END;
  UPDATE orders SET status = v_next, updated_at = now() WHERE id = p_order_id;
  INSERT INTO order_status_history(order_id, status) VALUES (p_order_id, v_next);
  INSERT INTO notifications(user_id, order_id, title, body)
  VALUES (o.customer_id, p_order_id, 'Order ' || p_order_id || ' ' || v_label, o.rider_name || ' marked your order ' || v_label || '.');
  IF v_next = 'delivered' THEN PERFORM _dispatch_to_rider(auth.uid()); END IF;
  RETURN v_next;
END $$;

CREATE OR REPLACE FUNCTION public.set_rider_availability(p_available boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_active_rider(auth.uid()) THEN RAISE EXCEPTION 'Not an active rider'; END IF;
  UPDATE riders SET is_available = p_available WHERE user_id = auth.uid();
  IF p_available THEN PERFORM _dispatch_to_rider(auth.uid()); END IF;
END $$;

CREATE OR REPLACE FUNCTION public.admin_assign_rider(p_order_id text, p_rider uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders%ROWTYPE;
BEGIN
  IF NOT has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR o.status NOT IN ('ready','picked_up','on_the_way') THEN RAISE EXCEPTION 'Only ready or in-transit orders can be assigned'; END IF;
  IF p_rider IS NULL THEN
    p_rider := _next_free_rider();
    IF p_rider IS NULL THEN RAISE EXCEPTION 'No free rider right now'; END IF;
  END IF;
  PERFORM _assign_order(p_order_id, p_rider);
END $$;

CREATE OR REPLACE FUNCTION public.admin_upsert_rider(p_email text, p_name text, p_phone text, p_zone text, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid;
BEGIN
  IF NOT has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  SELECT id INTO v_uid FROM auth.users WHERE lower(email) = lower(trim(p_email));
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No account with that email. Ask the rider to sign up first.'; END IF;
  IF length(trim(p_name)) < 2 THEN RAISE EXCEPTION 'Enter the rider name'; END IF;
  IF p_phone !~ '^2547[0-9]{8}$' THEN RAISE EXCEPTION 'Phone must look like 2547XXXXXXXX'; END IF;
  INSERT INTO riders(user_id, name, phone, zone, is_active) VALUES (v_uid, trim(p_name), p_phone, trim(p_zone), p_active)
  ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone, zone = EXCLUDED.zone, is_active = EXCLUDED.is_active;
  INSERT INTO user_roles(user_id, role) SELECT v_uid, 'delivery' WHERE NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = v_uid AND role = 'delivery');
  IF p_active THEN PERFORM _dispatch_to_rider(v_uid); END IF;
  RETURN v_uid;
END $$;

REVOKE EXECUTE ON FUNCTION public._assign_order(text, uuid), public._rider_is_free(uuid), public._next_free_rider(), public._dispatch_to_rider(uuid), public._auto_dispatch_ready() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.claim_order(text), public.advance_delivery(text), public.set_rider_availability(boolean), public.admin_assign_rider(text, uuid), public.admin_upsert_rider(text,text,text,text,boolean) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.claim_order(text), public.advance_delivery(text), public.set_rider_availability(boolean), public.admin_assign_rider(text, uuid), public.admin_upsert_rider(text,text,text,text,boolean) TO authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.riders;