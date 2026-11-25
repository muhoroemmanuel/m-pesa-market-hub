ALTER TABLE public.sellers
  ADD COLUMN seller_type text NOT NULL DEFAULT 'business';

ALTER TABLE public.sellers
  ADD CONSTRAINT sellers_type_check CHECK (seller_type IN ('business', 'sole_trader'));

REVOKE UPDATE ON public.sellers FROM authenticated;
GRANT UPDATE (name, location) ON public.sellers TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_seller_application(
  p_name text,
  p_location text,
  p_description text,
  p_products_offered text,
  p_registration_number text,
  p_phone text,
  p_business_type text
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
  IF p_business_type NOT IN ('business', 'sole_trader') THEN
    RAISE EXCEPTION 'Invalid seller type';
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
        seller_type = p_business_type,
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
      registration_number, phone, seller_type, approved, verified, status, submitted_at
    ) VALUES (
      auth.uid(), trim(p_name), trim(p_location), trim(p_description), trim(p_products_offered),
      trim(p_registration_number), trim(p_phone), p_business_type, false, false, 'pending', now()
    ) RETURNING id INTO v_seller_id;
  END IF;
  RETURN v_seller_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_seller_application(text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_seller_application(text, text, text, text, text, text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_seller_application(text, text, text, text, text, text) FROM authenticated;