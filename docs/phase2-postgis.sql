-- Phase 2 (optional, apply via Lovable / Supabase — do NOT hand-edit drizzle/ or supabase/migrations/)
-- Adds true DB-side radius search + accuracy metadata for precise pins.
-- Prerequisite: migration 0008 (sellers.pickup_lat/lng, orders.delivery_lat/lng).

create extension if not exists postgis;

-- 1. Generated geography column on sellers (auto backfill + stays in sync with lat/lng)
alter table public.sellers
  add column if not exists pickup_geo geography(point, 4326)
  generated always as (
    case
      when pickup_lat is not null and pickup_lng is not null
      then st_setsrid(st_makepoint(pickup_lng, pickup_lat), 4326)::geography
    end
  ) stored;

create index if not exists sellers_pickup_geo_idx
  on public.sellers using gist (pickup_geo);

-- Optional: index the buyer drop-off point too (for rider zone queries)
alter table public.orders
  add column if not exists delivery_geo geography(point, 4326)
  generated always as (
    case
      when delivery_lat is not null and delivery_lng is not null
      then st_setsrid(st_makepoint(delivery_lng, delivery_lat), 4326)::geography
    end
  ) stored;

create index if not exists orders_delivery_geo_idx
  on public.orders using gist (delivery_geo);

-- 2. Accuracy / source metadata (Phase 1 validates these client-side only)
alter table public.sellers
  add column if not exists pickup_accuracy_m double precision,
  add column if not exists pickup_source text
    check (pickup_source in ('gps', 'manual'));

alter table public.orders
  add column if not exists delivery_accuracy_m double precision,
  add column if not exists delivery_source text
    check (delivery_source in ('gps', 'manual'));

-- TODO (Lovable): update place_order_v2() to accept p_delivery_accuracy_m,
-- p_delivery_source and store them, and update submit_seller_application()
-- to accept pickup lat/lng directly. Validate: accuracy >= 0,
-- coordinates inside Kenya bbox (lat -5.0..5.1, lng 33.9..41.9), reject (0,0).

-- 3. Nearby products RPC (DB radius search, replaces client-side haversine sort)
create or replace function public.nearby_products(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision default 10000,
  p_limit integer default 50
)
returns table (
  product_id uuid,
  seller_id uuid,
  distance_m double precision
)
language sql
stable
as $$
  select
    p.id,
    p.seller_id,
    st_distance(s.pickup_geo, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography)::double precision
  from public.products p
  join public.sellers s on s.id = p.seller_id
  where s.pickup_geo is not null
    and st_dwithin(s.pickup_geo, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, p_radius_m)
  order by st_distance(s.pickup_geo, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography)
  limit p_limit;
$$;

-- Usage (from a TanStack server fn with the user-authenticated client):
--   supabase.rpc('nearby_products', { p_lat: -1.2921, p_lng: 36.8219, p_radius_m: 15000, p_limit: 50 })
