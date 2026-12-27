# Precise Location Upgrade — m-pesa-market-hub

Real stack found in this repo: **TanStack Start (Vite) + React 19 + Supabase + Drizzle + Leaflet 1.9.4** (Lovable-managed project). Nothing here is Next.js.

> **How to ship this:** review the diff in this clone, then commit/push through Lovable (preferred, per `AGENTS.md`). Schema is **not** changed in this phase — `sellers.pickup_lat/lng` and `orders.delivery_lat/lng` already exist (migration `0008`). Phase 2 (PostGIS) is documented at the bottom as a Lovable prompt + SQL, because `AGENTS.md` says not to edit `supabase/migrations/` or `drizzle/` by hand.

---

## 1. Audit — what was wrong with pinpointing

| # | Problem | Where |
|---|---------|-------|
| 1 | One-shot `getCurrentPosition({ enableHighAccuracy:true, timeout:10000 })` — no `maximumAge:0`, so browsers could return a **cached** fix from minutes ago / another place | `src/routes/index.tsx` checkout `locate()`, `src/routes/_authenticated/seller.tsx` `BusinessDialog` |
| 2 | Reported `coords.accuracy` was **thrown away** — a ±200m indoor fix was saved as if it were exact | both `locate()` functions |
| 3 | User never **saw or confirmed** where the pin landed — `DeliveryMap` was display-only, no draggable picker anywhere | `src/components/soko/DeliveryMap.tsx` |
| 4 | `validPin(0,0)` returned `true` — (0,0) is the Gulf of Guinea "no GPS fix" sentinel, and any point on Earth passed | `src/lib/delivery.ts` (test even asserted `validPin(0,0) === true`) |
| 5 | Pin was **optional** at checkout — only area + street were required, so most orders had no coordinates for the rider | `addressError()` |
| 6 | Seller **registration** (`register-seller.tsx`) captured shop location as free text only; `submit_seller_application()` accepts no coordinates, so a new shop couldn't set a pickup pin until after approval | `register-seller.tsx`, migration `0004`, `catalog.functions.ts` |
| 7 | No **nearby/distance** logic — buyers couldn't see how far a shop was, and there is no PostGIS/geography column or index | whole app |
| 8 | Rider/customer tracking showed static pins + a Google Maps link only — no accuracy circle, no pickup→dropoff line | `delivery.tsx`, `orders.$orderId.tsx` |

## 2. What this upgrade changes (Phase 1 — implemented, no DB migration)

### New files
- **`src/lib/geo.ts`** — pure helpers (server + client safe): `isValidPin()` (rejects null/NaN/(0,0)/out-of-range/**outside Kenya**), `haversineM()`, `formatDistance()`, `averageFixes()` (weighted by `1/accuracy²`), `isFresh()` (rejects fixes older than 30s), `NAIROBI` fallback centre.
- **`src/hooks/use-precise-location.ts`** — `watchPosition` hook with `enableHighAccuracy:true, maximumAge:0, timeout:15000`; collects up to 4 fixes, weighted-averages them, rejects fixes worse than 100m or outside Kenya, exposes `denied/unavailable/timeout/poor-accuracy` states. Stops watching on unmount.
- **`src/components/soko/LocationPicker.tsx`** — the confirmable pin: Leaflet map (dynamic import, same SSR-safe pattern as `DeliveryMap`, divIcon marker so no image assets), **tap map or drag pin** to set location, "Use my current location" button with multi-fix averaging, blue accuracy circle, live `lat, lng · ±Xm` readout, and warnings when accuracy is worse than the threshold.
- **`src/test/geo.test.ts`** — new tests for Kenya bounds, averaging, staleness.

### Changed files
- **`src/lib/delivery.ts`** — `validPin()` now delegates to strict `isValidPin()`; `Address` gains `accuracy` + `source ("gps" \| "manual")`; `addressError()` rejects pins with accuracy worse than `MAX_PIN_ACCURACY_M = 250m`; re-exports `haversineM/formatDistance` for existing callers.
- **`src/routes/index.tsx` (buyer)** — replaced the invisible one-shot "Use my current location" button with `<LocationPicker>` in checkout (threshold 100m), so buyers confirm their exact gate/house pin. Added a **"Near me"** toggle in the marketplace search bar: requests precise location via the hook, sorts products by haversine distance to each shop's pickup pin, and shows "800 m away" / "2.5 km away" on each card (±accuracy is displayed).
- **`src/routes/_authenticated/seller.tsx` (seller)** — `BusinessDialog` now uses `<LocationPicker>` (threshold 50m — stricter for shops) instead of the one-shot GPS button. Saves through the existing `updateSellerDetails` server function.
- **`src/routes/register-seller.tsx` + `catalog-schema.ts` + `catalog.functions.ts`** — seller application now accepts optional `pickupLat/pickupLng` (validated both-or-neither, in-range). Registration form shows the map picker next to the text location. Because the `submit_seller_application()` RPC has no coordinate params and RLS only allows sellers to update `name`/`location`, the server function saves the pin immediately after the RPC using the service-role admin client, scoped to the just-created seller + authenticated owner. Existing sellers without a pin are found via the new "Near me" catalogue data (below).
- **`src/lib/catalog.functions.ts`** — `Catalog.sellers` is now `SellerDetails[]`, exposing `pickupLat/pickupLng` so the buyer "Near me" sort can compute distances (previously only seller *name/location text* were exposed).
- **`src/components/soko/DeliveryMap.tsx`** (rider + customer views) — draws a blue **accuracy circle** when a pin has one, and a dashed **pickup → dropoff polyline** fitted to both points.
- **`src/test/delivery.test.ts`** — updated: `validPin(0,0) === false`, Nairobi accepted, London (outside Kenya) rejected, haversine/format tests, poor-accuracy rejection test.

### Thresholds (tune in one place each)
| Threshold | Value | Where |
|-----------|-------|-------|
| Fixes averaged | 4 (weighted 1/accuracy²) | `use-precise-location.ts`, `LocationPicker` |
| Warn buyer if GPS worse than | 100 m | checkout `requireAccuracyM={100}` |
| Warn seller if GPS worse than | 50 m | seller dialog / registration |
| Block checkout pin if worse than | 250 m | `MAX_PIN_ACCURACY_M` in `delivery.ts` |
| Fix considered stale | 30 s | `isFresh()` default |
| Service area | Kenya bbox lat −5.0…5.1, lng 33.9…41.9 | `KENYA_BBOX` in `geo.ts` |

> **Honest limitation:** `accuracy`/`source` are validated and warned about **on the client** in Phase 1, but are not yet persisted — the existing columns (`orders.delivery_lat/lng`, `sellers.pickup_lat/lng`) have no accuracy columns, and `place_order_v2()` doesn't accept them. Phase 2 below adds them. Full-precision doubles are stored (never rounded before saving; rounding is display-only).

## 3. How to test on a real phone (required — desktop GPS is fake)

1. Serve over HTTPS (or `localhost`) — geolocation only works in a secure context.
2. **Checkout:** marketplace → add item → checkout → tap "Use my current location", stay still/outdoors ~5–10s, confirm the blue circle shrinks, **drag the pin to your exact gate**, proceed. Try indoors first to see the ±accuracy warning.
3. **Near me:** on the home marketplace, tap "Near me" and allow location — cards should show distances and sort nearest-first. Shops without a pickup pin sink to the bottom (they have no distance).
4. **Seller:** seller workspace → business details → drag pin to shop entrance → save. New sellers: register-seller form now has the map picker.
5. **Rider/customer:** open a delivery/order with both pins — you should see the dashed route line; Google Maps directions use exact coordinates when a valid pin exists.
6. **Reverse geocoding (new):** in checkout, tap "Use my current location" or drag the pin — wait ~1s and the **Area / town** and **Estate / road** fields should auto-fill (e.g. "Nairobi" / "Westlands, Rhapta Road"), and the resolved address appears under the map. Type your own estate name, then drag the pin again — your text must NOT be overwritten. Same behaviour for the one-line location in seller settings / registration.
7. **Live rider GPS (new):** with two accounts/phones — rider claims an order, taps **"Share my live location"** and starts moving; the customer's order page should show a moving blue rider pin with "updated just now · ±Xm". Rider taps **Stop sharing** (or delivers the order) and the customer's pin stops updating. Note: broadcast works immediately; the persisted last-known position (shown instantly on page open) needs `docs/phase3-live-rider-tracking.sql` applied via Lovable.

## 4. Verification done in this clone

- `npx tsc --noEmit` — clean
- `npx vitest run` — **35 tests passed** (6 files, incl. `geo.test.ts` + `reverse-geocode.test.ts`)
- `npm run build` — succeeds (TanStack Start/Nitro build)

## 5. Phase 2 — PostGIS nearby search at scale (Lovable prompt, not applied here)

Haversine sorting over the loaded catalogue is fine for hundreds of shops. When catalogue grows, ask Lovable to apply `docs/phase2-postgis.sql` (included), which:

1. Adds generated `pickup_geo geography(Point,4326)` + GiST index on `sellers`, backfills automatically.
2. Adds `nearby_products(lat, lng, radius_m)` RPC using `ST_DWithin` — true DB radius search.
3. Adds `orders.delivery_accuracy_m / delivery_source` and `sellers.pickup_accuracy_m / pickup_source`, and updates `place_order_v2()` to store them.

Then swap the client-side sort in `src/routes/index.tsx` for a call to that RPC via a TanStack server function (pattern already used in `catalog.functions.ts`).

## 6. Phase 3 — Reverse geocoding (implemented)

Dragging a pin now resolves its address and auto-fills the forms:

- **`src/lib/reverse-geocode.ts`** — pure Nominatim response parser: `road` (incl. house number), `suburb`, `area` (city/town), `county` (suffix stripped), plus `placeArea()` / `placeStreet()` / `composePlaceLine()` composers with de-duplication.
- **`src/lib/reverse-geocode.functions.ts`** — TanStack server function calling OpenStreetMap Nominatim server-side (proper identifying User-Agent per Nominatim policy; failures resolve to `null` so checkout never breaks).
- **`src/hooks/use-reverse-geocode.ts`** — 700ms debounce (≤1 req/s policy), cache by 5dp-rounded coords, cancellation-safe.
- **`LocationPicker`** gained `resolveAddress` + `onPlaceResolved` props and shows the resolved address under the map ("Finding the address for this pin…" while resolving).
- **Wiring:** checkout auto-fills **area** + **street**; seller dialog and registration auto-fill the one-line **location**. Auto-fill only writes to empty fields or values it previously auto-filled itself — manual edits are never overwritten.

Known limit: Nominatim/OSM rural addressing is thin (a pin in a rural area may resolve to just a town/county). That's fine — the typed fields remain editable and the coordinates are what the rider navigates by.

## 7. Phase 4 — Live rider GPS tracking (implemented; persistence via Lovable SQL)

- **`src/hooks/use-live-rider.ts`**
  - `useLiveRiderPublisher(orderId, enabled)` — rider side: `watchPosition` (high accuracy, no cached fixes), rejects out-of-Kenya fixes, refuses to send fixes worse than ±250m, throttles via `shouldSendPosition()` (send on ≥25m movement or ≥10s heartbeat). Started/stopped only by the rider's explicit toggle; cleanup always clears the watch and leaves the channel.
  - `useLiveRiderPosition(orderId, enabled)` — customer side: instant Realtime **broadcast** updates (channel `live-delivery-<orderId>`) + 10s polling of the persisted last-known position, so opening the page mid-delivery shows the rider immediately. Timestamp-guarded (stale echoes ignored).
- **`src/lib/rider-tracking.ts`** — data boundary: `reportRiderPosition()` / `getRiderLivePosition()` RPC wrappers that fail softly (return `false`/`null`) until the SQL below is applied — broadcast keeps working regardless.
- **`src/lib/geo.ts`** — `shouldSendPosition()` throttle + `formatAge()` ("just now / 3 min ago") helpers, unit-tested.
- **Rider panel (`delivery.tsx`)** — per active order: "Share my live location" toggle with live status (±accuracy, last update, GPS-denied/poor-accuracy guidance), and the rider's own blue live pin on the map.
- **Customer tracking (`orders.$orderId.tsx`)** — moving blue rider pin with accuracy circle, plus "Your rider is sharing live location · ±Xm · updated …" (or "Waiting for your rider to share…"). Stops as soon as the order is delivered.
- **`DeliveryMap`** — new `"rider"` pin kind (blue, larger; excluded from the shop→customer route line, included in map bounds).
- **`docs/phase3-live-rider-tracking.sql`** (apply via Lovable): adds `riders.current_lat/lng/accuracy_m/location_updated_at/current_order_id`, an own-row UPDATE policy, and two SECURITY DEFINER RPCs — needed because `riders` RLS only lets a rider read their own row, so customers must read position through `get_rider_live_position()` (gated by `can_view_order()` + in-transit status) rather than the table. `update_rider_location()` validates assigned-rider + active order + Kenya bbox server-side.

**Privacy model:** tracking is opt-in per order, only while the rider's page is open and sharing is on, only for the assigned order, and exposure ends at delivery. Broadcast payloads carry coordinates only. Hardening for production: switch broadcast to private Realtime channels with `realtime.messages` RLS scoped by `can_view_order()`, and clear `riders.current_*` in `advance_delivery()` on delivered.

## 8. Still to consider (not implemented)

- **Address search box** on `LocationPicker` (Nominatim search) for users who can't use GPS and don't know coordinates — reverse geocoding now covers the "pin → address" direction.
- **Background rider tracking** — browsers stop `watchPosition` when the tab/app is closed; true background GPS needs a PWA/native shell. Current design covers "app open while delivering", which matches how the rider panel is used.
- **Store accuracy/source for delivery & pickup pins** — needs `delivery_accuracy_m/source` columns + `place_order_v2()` update (in `docs/phase2-postgis.sql`); Phase 1 validates client-side only.
