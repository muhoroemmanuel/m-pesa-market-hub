create type public.app_role as enum ('shopper', 'seller', 'delivery', 'admin');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "Users can read their own profile" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "Users can update their own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users can read their own roles" on public.user_roles for select to authenticated using (auth.uid() = user_id);

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role = _role
  )
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, phone)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1)),
    nullif(new.raw_user_meta_data ->> 'phone', '')
  ) on conflict (id) do nothing;
  insert into public.user_roles (user_id, role)
  values (new.id, 'shopper') on conflict (user_id, role) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create table public.sellers (
  id text primary key default gen_random_uuid()::text,
  owner_user_id uuid unique references public.profiles(id) on delete set null,
  name text not null,
  location text not null default '',
  approved boolean not null default false,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.sellers to anon, authenticated;
grant update (name, location) on public.sellers to authenticated;
grant all on public.sellers to service_role;
alter table public.sellers enable row level security;
create policy "Anyone can browse approved sellers" on public.sellers for select to anon, authenticated using (approved = true);
create policy "Sellers can read their own business" on public.sellers for select to authenticated using (owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller'));
create policy "Sellers can update their own business details" on public.sellers for update to authenticated
using (owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller'))
with check (owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller'));
create trigger sellers_set_updated_at before update on public.sellers
for each row execute function public.set_updated_at();

create table public.products (
  id text primary key default gen_random_uuid()::text,
  seller_id text not null references public.sellers(id) on delete cascade,
  name text not null,
  price integer not null check (price > 0),
  stock integer not null default 0 check (stock >= 0),
  category text not null,
  image text not null,
  rating numeric(2,1) not null default 0 check (rating >= 0 and rating <= 5),
  reviews integer not null default 0 check (reviews >= 0),
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.products to anon, authenticated;
grant insert (seller_id, name, price, stock, category, image, description) on public.products to authenticated;
grant update (seller_id, name, price, stock, category, image, description) on public.products to authenticated;
grant delete on public.products to authenticated;
grant all on public.products to service_role;
alter table public.products enable row level security;
create policy "Anyone can browse approved seller products" on public.products for select to anon, authenticated
using (exists (select 1 from public.sellers s where s.id = seller_id and s.approved = true));
create policy "Sellers can read all their own products" on public.products for select to authenticated
using (exists (select 1 from public.sellers s where s.id = seller_id and s.owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller')));
create policy "Sellers can create their own products" on public.products for insert to authenticated
with check (exists (select 1 from public.sellers s where s.id = seller_id and s.owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller')));
create policy "Sellers can update their own products" on public.products for update to authenticated
using (exists (select 1 from public.sellers s where s.id = seller_id and s.owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller')))
with check (exists (select 1 from public.sellers s where s.id = seller_id and s.owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller')));
create policy "Sellers can delete their own products" on public.products for delete to authenticated
using (exists (select 1 from public.sellers s where s.id = seller_id and s.owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller')));
create trigger products_set_updated_at before update on public.products
for each row execute function public.set_updated_at();

create policy "Anyone can view product images" on storage.objects for select to anon, authenticated
using (bucket_id = 'product-images');
create policy "Sellers can upload their own product images" on storage.objects for insert to authenticated
with check (bucket_id = 'product-images' and exists (select 1 from public.sellers s where s.id = (storage.foldername(name))[1] and s.owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller')));
create policy "Sellers can update their own product images" on storage.objects for update to authenticated
using (bucket_id = 'product-images' and exists (select 1 from public.sellers s where s.id = (storage.foldername(name))[1] and s.owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller')))
with check (bucket_id = 'product-images' and exists (select 1 from public.sellers s where s.id = (storage.foldername(name))[1] and s.owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller')));
create policy "Sellers can delete their own product images" on storage.objects for delete to authenticated
using (bucket_id = 'product-images' and exists (select 1 from public.sellers s where s.id = (storage.foldername(name))[1] and s.owner_user_id = auth.uid() and public.has_role(auth.uid(), 'seller')));

insert into public.sellers (id, name, location, approved, verified) values
('s1', 'Nairobi Gadget Hub', 'Moi Avenue, Nairobi', true, true),
('s2', 'Maasai Market Crafts', 'Westlands, Nairobi', true, true),
('s3', 'Mama Njeri Fresh', 'Kiambu', true, false),
('s4', 'Kilimani Beauty Co.', 'Kilimani, Nairobi', true, true),
('s5', 'Mombasa Kikoi House', 'Old Town, Mombasa', false, false),
('s6', 'Eldoret Home Living', 'Eldoret', false, false);

insert into public.products (id, seller_id, name, price, stock, category, image, rating, reviews, description) values
('p1', 's1', 'Tecno Spark 20 Pro', 24999, 14, 'Electronics', 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&q=70&auto=format&fit=crop', 4.5, 212, '6.78" display, 256GB storage, 5000mAh battery. Dual SIM, Safaricom ready.'),
('p2', 's1', 'Oraimo FreePods 4', 3499, 40, 'Electronics', 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=600&q=70&auto=format&fit=crop', 4.3, 540, 'ANC wireless earbuds with 35h playtime.'),
('p3', 's1', 'Solar Power Bank 20,000mAh', 2899, 22, 'Electronics', 'https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?w=600&q=70&auto=format&fit=crop', 4.1, 98, 'Charge on the go, even off-grid. Two USB ports + torch.'),
('p4', 's2', 'Maasai Beaded Necklace', 1800, 30, 'Crafts', 'https://images.unsplash.com/photo-1611085583191-a3b181a88401?w=600&q=70&auto=format&fit=crop', 4.8, 76, 'Handmade by artisans in Narok. Each piece unique.'),
('p5', 's2', 'Kiondo Sisal Basket', 2400, 18, 'Crafts', 'https://images.unsplash.com/photo-1595411425732-e69c1abe2763?w=600&q=70&auto=format&fit=crop', 4.7, 51, 'Traditional woven sisal basket with leather straps.'),
('p6', 's2', 'Soapstone Elephant Set', 3200, 9, 'Home', 'https://images.unsplash.com/photo-1578662996442-48f60103fc96?w=600&q=70&auto=format&fit=crop', 4.6, 33, 'Hand-carved Kisii soapstone, set of three.'),
('p7', 's3', 'Kenya AA Coffee 500g', 950, 60, 'Groceries', 'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=600&q=70&auto=format&fit=crop', 4.9, 320, 'Single-origin from Nyeri highlands, medium roast.'),
('p8', 's3', 'Kericho Gold Tea 250g', 380, 120, 'Groceries', 'https://images.unsplash.com/photo-1597481499750-3e6b22637e12?w=600&q=70&auto=format&fit=crop', 4.7, 410, 'Premium loose-leaf black tea.'),
('p9', 's3', 'Organic Honey 1kg', 1200, 25, 'Groceries', 'https://images.unsplash.com/photo-1587049352846-4a222e784d38?w=600&q=70&auto=format&fit=crop', 4.8, 140, 'Raw honey from Baringo beekeepers.'),
('p10', 's4', 'Shea & Baobab Body Butter', 1450, 35, 'Beauty', 'https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?w=600&q=70&auto=format&fit=crop', 4.6, 88, 'Whipped body butter with baobab oil. 250ml.'),
('p11', 's4', 'Black Soap Bar (3 pack)', 750, 50, 'Beauty', 'https://images.unsplash.com/photo-1600857544200-b2f666a9a2ec?w=600&q=70&auto=format&fit=crop', 4.4, 64, 'Gentle natural cleanser for all skin types.'),
('p12', 's2', 'Kitenge Print Tote', 1650, 27, 'Fashion', 'https://images.unsplash.com/photo-1591561954557-26941169b49e?w=600&q=70&auto=format&fit=crop', 4.5, 47, 'Vibrant ankara tote with inner zip pocket.');