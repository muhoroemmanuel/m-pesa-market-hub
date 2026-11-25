ALTER TABLE public.sellers
  ADD COLUMN description text NOT NULL DEFAULT '',
  ADD COLUMN products_offered text NOT NULL DEFAULT '',
  ADD COLUMN registration_number text NOT NULL DEFAULT '',
  ADD COLUMN phone text NOT NULL DEFAULT '',
  ADD COLUMN status text NOT NULL DEFAULT 'pending',
  ADD COLUMN rejection_reason text,
  ADD COLUMN submitted_at timestamp with time zone NOT NULL DEFAULT now(),
  ADD COLUMN reviewed_at timestamp with time zone,
  ADD COLUMN reviewed_by uuid;

UPDATE public.sellers
SET status = CASE WHEN approved THEN 'approved' ELSE 'pending' END;

ALTER TABLE public.sellers
  ADD CONSTRAINT sellers_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'suspended'));

DROP POLICY "Sellers can read their own business" ON public.sellers;
CREATE POLICY "Owners can read their seller application"
ON public.sellers FOR SELECT TO authenticated
USING (owner_user_id = auth.uid());

CREATE POLICY "Admins can review seller applications"
ON public.sellers FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY "Sellers can update their own business details" ON public.sellers;
CREATE POLICY "Approved sellers can update their business details"
ON public.sellers FOR UPDATE TO authenticated
USING (owner_user_id = auth.uid() AND approved = true AND public.has_role(auth.uid(), 'seller'))
WITH CHECK (owner_user_id = auth.uid() AND approved = true AND public.has_role(auth.uid(), 'seller'));

REVOKE UPDATE ON public.sellers FROM authenticated;
GRANT UPDATE (name, location, description, products_offered, registration_number, phone) ON public.sellers TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_seller_application(
  p_name text,
  p_location text,
  p_description text,
  p_products_offered text,
  p_registration_number text,
  p_phone text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF char_length(trim(p_name)) < 2 OR char_length(p_name) > 120
     OR char_length(trim(p_location)) < 2 OR char_length(p_location) > 200
     OR char_length(trim(p_description)) < 20 OR char_length(p_description) > 2000
     OR char_length(trim(p_products_offered)) < 3 OR char_length(p_products_offered) > 500
     OR char_length(trim(p_registration_number)) < 3 OR char_length(p_registration_number) > 80
     OR char_length(trim(p_phone)) < 7 OR char_length(p_phone) > 20 THEN
    RAISE EXCEPTION 'Invalid seller application details';
  END IF;

  SELECT id INTO v_seller_id FROM public.sellers WHERE owner_user_id = auth.uid();
  IF v_seller_id IS NOT NULL THEN
    UPDATE public.sellers
    SET name = trim(p_name),
        location = trim(p_location),
        description = trim(p_description),
        products_offered = trim(p_products_offered),
        registration_number = trim(p_registration_number),
        phone = trim(p_phone),
        approved = false,
        status = 'pending',
        rejection_reason = NULL,
        submitted_at = now(),
        reviewed_at = NULL,
        reviewed_by = NULL,
        updated_at = now()
    WHERE id = v_seller_id AND owner_user_id = auth.uid() AND status IN ('pending', 'rejected');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'This application cannot be resubmitted';
    END IF;
  ELSE
    INSERT INTO public.sellers (
      owner_user_id, name, location, description, products_offered,
      registration_number, phone, approved, verified, status, submitted_at
    ) VALUES (
      auth.uid(), trim(p_name), trim(p_location), trim(p_description), trim(p_products_offered),
      trim(p_registration_number), trim(p_phone), false, false, 'pending', now()
    ) RETURNING id INTO v_seller_id;
  END IF;
  RETURN v_seller_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_seller_application(text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_seller_application(text, text, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_seller_application(
  p_seller_id text,
  p_decision text,
  p_reason text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Administrator access required';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected', 'suspended') THEN
    RAISE EXCEPTION 'Invalid review decision';
  END IF;
  IF p_decision = 'rejected' AND char_length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'A rejection reason is required';
  END IF;

  UPDATE public.sellers
  SET approved = p_decision = 'approved',
      status = p_decision,
      rejection_reason = CASE WHEN p_decision = 'rejected' THEN trim(p_reason) ELSE NULL END,
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      updated_at = now()
  WHERE id = p_seller_id AND owner_user_id IS NOT NULL
  RETURNING owner_user_id INTO v_owner;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Seller application not found';
  END IF;

  IF p_decision = 'approved' THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_owner, 'seller')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.review_seller_application(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_seller_application(text, text, text) TO authenticated;

DROP POLICY "Sellers can create their own products" ON public.products;
CREATE POLICY "Approved sellers can create their own products"
ON public.products FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = products.seller_id AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
));

DROP POLICY "Sellers can update their own products" ON public.products;
CREATE POLICY "Approved sellers can update their own products"
ON public.products FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = products.seller_id AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = products.seller_id AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
));

DROP POLICY "Sellers can delete their own products" ON public.products;
CREATE POLICY "Approved sellers can delete their own products"
ON public.products FOR DELETE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = products.seller_id AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
));

DROP POLICY "Sellers can upload their own product images" ON storage.objects;
CREATE POLICY "Approved sellers can upload their own product images"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'product-images' AND EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = (storage.foldername(name))[1] AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
));

DROP POLICY "Sellers can update their own product images" ON storage.objects;
CREATE POLICY "Approved sellers can update their own product images"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'product-images' AND EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = (storage.foldername(name))[1] AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
))
WITH CHECK (bucket_id = 'product-images' AND EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = (storage.foldername(name))[1] AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
));

DROP POLICY "Sellers can delete their own product images" ON storage.objects;
CREATE POLICY "Approved sellers can delete their own product images"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'product-images' AND EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = (storage.foldername(name))[1] AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
));