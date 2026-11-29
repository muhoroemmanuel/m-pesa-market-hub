DROP FUNCTION public.confirm_delivery(text, text);
CREATE FUNCTION public.confirm_delivery(p_order_id text, p_code text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
    RETURN 4 - c.attempts;
  END IF;
  UPDATE orders SET status = 'delivered', updated_at = now() WHERE id = p_order_id;
  INSERT INTO order_status_history(order_id, status) VALUES (p_order_id, 'delivered');
  INSERT INTO rider_payouts(rider_id, order_id, amount) VALUES (auth.uid(), p_order_id, 150) ON CONFLICT (order_id) DO NOTHING;
  INSERT INTO notifications(user_id, order_id, title, body)
  VALUES (o.customer_id, p_order_id, 'Order ' || p_order_id || ' delivered', 'Thanks for shopping with Soko!');
  PERFORM _dispatch_to_rider(auth.uid());
  RETURN -1;
END $$;
REVOKE EXECUTE ON FUNCTION public.confirm_delivery(text,text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.confirm_delivery(text,text) TO authenticated;