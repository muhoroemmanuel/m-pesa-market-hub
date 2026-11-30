CREATE UNIQUE INDEX orders_one_active_per_rider ON public.orders(rider_id) WHERE rider_id IS NOT NULL AND status IN ('ready','picked_up','on_the_way');
ALTER TABLE public.delivery_codes ADD COLUMN code_hash text;
UPDATE public.delivery_codes SET code_hash = extensions.crypt(code, extensions.gen_salt('bf')) WHERE code_hash IS NULL;
ALTER TABLE public.delivery_codes ADD CONSTRAINT delivery_code_attempt_range CHECK (attempts BETWEEN 0 AND 5);

CREATE OR REPLACE FUNCTION public._next_free_rider() RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_rider uuid;
BEGIN
 SELECT r.user_id INTO v_rider FROM riders r WHERE _rider_is_free(r.user_id)
 ORDER BY (SELECT count(*) FROM orders o WHERE o.rider_id=r.user_id AND o.status='delivered' AND o.updated_at >= date_trunc('day',now())), r.created_at
 LIMIT 1 FOR UPDATE OF r SKIP LOCKED;
 RETURN v_rider;
END $$;

CREATE OR REPLACE FUNCTION public._assign_order(p_order_id text,p_rider uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r riders%ROWTYPE; o orders%ROWTYPE;
BEGIN
 SELECT * INTO o FROM orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR o.status <> 'ready' THEN RAISE EXCEPTION 'Only ready orders can be assigned; pickup has not started'; END IF;
 SELECT * INTO r FROM riders WHERE user_id=p_rider FOR UPDATE;
 IF NOT FOUND OR NOT r.is_active OR NOT has_role(p_rider,'delivery') THEN RAISE EXCEPTION 'Rider is not active'; END IF;
 IF o.rider_id=p_rider THEN RETURN; END IF;
 IF NOT r.is_available OR EXISTS(SELECT 1 FROM orders WHERE rider_id=p_rider AND status IN ('ready','picked_up','on_the_way')) THEN RAISE EXCEPTION 'Rider is off duty or already has an active delivery'; END IF;
 UPDATE orders SET rider_id=r.user_id,rider_name=r.name,rider_phone=r.phone,updated_at=now() WHERE id=p_order_id;
 INSERT INTO notifications(user_id,order_id,title,body) VALUES
 (o.customer_id,p_order_id,'Rider assigned to '||p_order_id,r.name||' will deliver your order.'),
 (r.user_id,p_order_id,'New delivery '||p_order_id,'You have been assigned a delivery.');
 IF o.rider_id IS NOT NULL THEN
 INSERT INTO notifications(user_id,order_id,title,body) VALUES(o.rider_id,p_order_id,'Delivery reassigned','Order '||p_order_id||' has been assigned to another rider.');
 END IF;
END $$;

CREATE OR REPLACE FUNCTION public._dispatch_to_rider(p_rider uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_order text;
BEGIN
 PERFORM 1 FROM riders WHERE user_id=p_rider FOR UPDATE SKIP LOCKED;
 IF NOT FOUND OR NOT _rider_is_free(p_rider) THEN RETURN; END IF;
 SELECT id INTO v_order FROM orders WHERE status='ready' AND rider_id IS NULL ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF v_order IS NOT NULL THEN PERFORM _assign_order(v_order,p_rider); END IF;
END $$;

CREATE OR REPLACE FUNCTION public.admin_assign_rider(p_order_id text,p_rider uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o orders%ROWTYPE;
BEGIN
 IF NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
 SELECT * INTO o FROM orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR o.status <> 'ready' THEN RAISE EXCEPTION 'Riders can only be changed before pickup'; END IF;
 IF p_rider IS NULL THEN p_rider:=_next_free_rider(); IF p_rider IS NULL THEN RAISE EXCEPTION 'No free rider right now'; END IF; END IF;
 PERFORM _assign_order(p_order_id,p_rider);
END $$;

CREATE OR REPLACE FUNCTION public.advance_delivery(p_order_id text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o orders%ROWTYPE; v_next text; v_label text; v_code text;
BEGIN
 SELECT * INTO o FROM orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR o.rider_id IS DISTINCT FROM auth.uid() OR NOT is_active_rider(auth.uid()) THEN RAISE EXCEPTION 'This delivery is not assigned to you'; END IF;
 IF o.status='on_the_way' THEN RAISE EXCEPTION 'Enter the customer''s delivery code to finish'; END IF;
 v_next:=CASE o.status WHEN 'ready' THEN 'picked_up' WHEN 'picked_up' THEN 'on_the_way' END;
 IF v_next IS NULL THEN RAISE EXCEPTION 'Order cannot move forward from %',o.status; END IF;
 v_label:=CASE v_next WHEN 'picked_up' THEN 'picked up' ELSE 'on the way' END;
 UPDATE orders SET status=v_next,updated_at=now() WHERE id=p_order_id;
 INSERT INTO order_status_history(order_id,status) VALUES(p_order_id,v_next);
 IF v_next='on_the_way' THEN
 v_code:=lpad(((('x'||encode(extensions.gen_random_bytes(4),'hex'))::bit(32)::bigint)%10000)::text,4,'0');
 INSERT INTO delivery_codes(order_id,code,code_hash) VALUES(p_order_id,v_code,extensions.crypt(v_code,extensions.gen_salt('bf')))
 ON CONFLICT(order_id) DO UPDATE SET code=EXCLUDED.code,code_hash=EXCLUDED.code_hash,attempts=0,created_at=now();
 END IF;
 INSERT INTO notifications(user_id,order_id,title,body) VALUES(o.customer_id,p_order_id,'Order '||p_order_id||' '||v_label,o.rider_name||' marked your order '||v_label||'.'||CASE WHEN v_next='on_the_way' THEN ' Open your order to see the delivery code.' ELSE '' END);
 RETURN v_next;
END $$;

CREATE OR REPLACE FUNCTION public.confirm_delivery(p_order_id text,p_code text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o orders%ROWTYPE; c delivery_codes%ROWTYPE;
BEGIN
 SELECT * INTO o FROM orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR o.rider_id IS DISTINCT FROM auth.uid() OR NOT is_active_rider(auth.uid()) THEN RAISE EXCEPTION 'This delivery is not assigned to you'; END IF;
 IF o.status <> 'on_the_way' THEN RAISE EXCEPTION 'Order is not on the way'; END IF;
 SELECT * INTO c FROM delivery_codes WHERE order_id=p_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'No delivery code for this order'; END IF;
 IF c.attempts >= 5 THEN RAISE EXCEPTION 'Too many wrong codes. Ask an admin to help finish this delivery'; END IF;
 IF trim(coalesce(p_code,'')) !~ '^[0-9]{4}$' OR extensions.crypt(trim(coalesce(p_code,'')),c.code_hash) IS DISTINCT FROM c.code_hash THEN
 UPDATE delivery_codes SET attempts=attempts+1 WHERE order_id=p_order_id;
 RETURN 4-c.attempts;
 END IF;
 UPDATE orders SET status='delivered',updated_at=now() WHERE id=p_order_id;
 UPDATE delivery_codes SET code='' WHERE order_id=p_order_id;
 INSERT INTO order_status_history(order_id,status) VALUES(p_order_id,'delivered');
 INSERT INTO rider_payouts(rider_id,order_id,amount) VALUES(auth.uid(),p_order_id,150) ON CONFLICT(order_id) DO NOTHING;
 INSERT INTO notifications(user_id,order_id,title,body) VALUES(o.customer_id,p_order_id,'Order '||p_order_id||' delivered','Thanks for shopping with Soko!');
 PERFORM _dispatch_to_rider(auth.uid());
 RETURN -1;
END $$;
COMMENT ON COLUMN public.delivery_codes.code IS 'Temporary customer-only recovery value, private to RPCs; erased after delivery. Verification uses code_hash.';
REVOKE EXECUTE ON FUNCTION public._next_free_rider(),public._assign_order(text,uuid),public._dispatch_to_rider(uuid) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.advance_delivery(text),public.confirm_delivery(text,text),public.admin_assign_rider(text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.advance_delivery(text),public.confirm_delivery(text,text),public.admin_assign_rider(text,uuid) TO authenticated;