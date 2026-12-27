-- Phase 3 (apply via Lovable / Supabase — do NOT hand-edit drizzle/ or supabase/migrations/)
-- Live rider GPS: persisted last-known position behind gated RPCs.
--
-- Why RPCs instead of direct table reads?
-- `riders` RLS (migration 0007) only lets a rider read their OWN row
-- ("Riders read own entry, admins read all"), so a customer can never
-- SELECT a rider's current_lat directly. The SECURITY DEFINER RPCs below
-- enforce the access rules server-side:
--   * update_rider_location   — only the assigned, active rider, only while
--                               that order is ready/picked_up/on_the_way
--   * get_rider_live_position — only callers who can already view the order
--                               (customer, assigned rider, order seller, admin)
-- Coordinates are validated against the Kenya bbox, matching the client.
--
-- The app also broadcasts positions over Realtime (channel
-- `live-delivery-<orderId>`), which works even before this SQL is applied;
-- these RPCs add a durable last-known position for polling/first paint.

alter table public.riders
  add column if not exists current_lat double precision,
  add column if not exists current_lng double precision,
  add column if not exists current_accuracy_m double precision,
  add column if not exists location_updated_at timestamptz,
  add column if not exists current_order_id text;

-- Rider may update their own row (general UPDATE rights; the RPC below is
-- still the recommended path because it validates order ownership).
drop policy if exists "Riders update own entry" on public.riders;
create policy "Riders update own entry" on public.riders
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Realtime: riders is already in the supabase_realtime publication (0007).
-- Note postgres_changes respects RLS, so customers won't receive rider-row
-- events — that's expected; the customer UI uses broadcast + RPC polling.

create or replace function public.update_rider_location(
  p_order_id text,
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m double precision default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_active_rider(auth.uid()) then
    raise exception 'Only active riders can report a location';
  end if;
  -- Kenya service bbox (same bounds as src/lib/geo.ts) + (0,0) sentinel guard
  if p_lat is null or p_lng is null
     or (p_lat = 0 and p_lng = 0)
     or p_lat not between -5.0 and 5.1
     or p_lng not between 33.9 and 41.9 then
    raise exception 'Location outside the service area';
  end if;
  if p_accuracy_m is not null and p_accuracy_m < 0 then
    raise exception 'Accuracy must not be negative';
  end if;
  if not exists (
    select 1 from public.orders
    where id = p_order_id
      and rider_id = auth.uid()
      and status in ('ready', 'picked_up', 'on_the_way')
  ) then
    raise exception 'This order is not assigned to you';
  end if;

  update public.riders
  set current_lat = p_lat,
      current_lng = p_lng,
      current_accuracy_m = p_accuracy_m,
      current_order_id = p_order_id,
      location_updated_at = now()
  where user_id = auth.uid();
end;
$$;

create or replace function public.get_rider_live_position(p_order_id text)
returns table (
  lat double precision,
  lng double precision,
  accuracy_m double precision,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select r.current_lat, r.current_lng, r.current_accuracy_m, r.location_updated_at
  from public.riders r
  join public.orders o on o.rider_id = r.user_id
  where o.id = p_order_id
    and o.status in ('ready', 'picked_up', 'on_the_way')
    and r.current_lat is not null
    and r.current_lng is not null
    and public.can_view_order(p_order_id);
$$;

revoke execute on function public.update_rider_location(text, double precision, double precision, double precision) from anon, public;
revoke execute on function public.get_rider_live_position(text) from anon, public;
grant execute on function public.update_rider_location(text, double precision, double precision, double precision) to authenticated;
grant execute on function public.get_rider_live_position(text) to authenticated;

-- Privacy notes:
-- * Positions are only exposed while the order is in transit (status filter
--   above) and only to parties who can already view the order.
-- * Optional hardening: when advance_delivery() marks an order delivered,
--   also null out riders.current_* for that rider; the status filter already
--   stops exposure either way.
-- * Broadcast channels (`live-delivery-<orderId>`) are public channels:
--   payloads carry coordinates only. For production, switch to private
--   Realtime channels with RLS on realtime.messages scoped by can_view_order.
