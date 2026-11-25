DROP POLICY "Approved sellers can upload their own product images" ON storage.objects;
CREATE POLICY "Approved sellers can upload their own product images"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'product-images' AND EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = (storage.foldername(storage.objects.name))[1] AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
));

DROP POLICY "Approved sellers can update their own product images" ON storage.objects;
CREATE POLICY "Approved sellers can update their own product images"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'product-images' AND EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = (storage.foldername(storage.objects.name))[1] AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
))
WITH CHECK (bucket_id = 'product-images' AND EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = (storage.foldername(storage.objects.name))[1] AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
));

DROP POLICY "Approved sellers can delete their own product images" ON storage.objects;
CREATE POLICY "Approved sellers can delete their own product images"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'product-images' AND EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = (storage.foldername(storage.objects.name))[1] AND s.owner_user_id = auth.uid()
    AND s.approved = true AND public.has_role(auth.uid(), 'seller')
));

DROP POLICY "Sellers can view their own product images" ON storage.objects;
CREATE POLICY "Sellers can view their own product images"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'product-images' AND EXISTS (
  SELECT 1 FROM public.sellers s
  WHERE s.id = (storage.foldername(storage.objects.name))[1] AND s.owner_user_id = auth.uid()
    AND public.has_role(auth.uid(), 'seller')
));