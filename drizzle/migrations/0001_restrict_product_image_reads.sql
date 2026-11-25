drop policy if exists "Anyone can view product images" on storage.objects;
create policy "Anyone can view images of listed products" on storage.objects for select to anon, authenticated
using (bucket_id = 'product-images' and exists (select 1 from public.products p join public.sellers s on s.id = p.seller_id where p.image = storage.objects.name and s.approved = true));
create policy "Sellers can view their own product images" on storage.objects for select to authenticated
using (bucket_id = 'product-images' and exists (select 1 from public.sellers s where s.id = (storage.foldername(name))[1] and s.owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller')));