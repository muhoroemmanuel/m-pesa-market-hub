# Delivery improvements: directions, pickup details and proof of delivery

## What you will get
1. **Better delivery address at checkout**
   - Separate fields: area/town, estate or street, building/house, landmark and gate notes.
   - "Use my current location" button that saves the exact map pin (optional, customer can still type).
2. **Rider sees where to pick up**
   - Each delivery card shows a "Pick up" step per shop (shop name, address, phone, items to collect), then a "Deliver to" step for the customer.
   - Shops are listed in a sensible order when an order has items from more than one shop.
3. **One-tap directions and contact**
   - "Directions" buttons open Google Maps navigation to the shop and to the customer (uses the pin if saved, otherwise the typed address).
   - Call and WhatsApp buttons for the shop and the customer.
4. **Small in-app map**
   - Free OpenStreetMap map on the rider card and the customer's order page showing shop and drop-off pins.
5. **Delivery code (proof of delivery)**
   - When the rider is on the way, the customer sees a 4-digit code on their order page.
   - The rider must enter that code to mark the order delivered; wrong codes are refused and limited to a few tries.
6. **Earnings record**
   - Each completed drop is saved with its payout (KES 150), so rider earnings come from saved records instead of being estimated on screen.

## Technical details
- Migration (additive): `orders` gets `address_area`, `address_street`, `address_building`, `address_landmark`, `delivery_lat`, `delivery_lng`, `delivery_code_hash`, `code_attempts`; `sellers` gets `pickup_lat`, `pickup_lng` (optional); new `rider_payouts` table (rider_id, order_id, amount, created_at) with GRANTs + RLS (rider reads own, admin reads all).
- `place_order` accepts the structured address + optional pin; keeps writing the combined `location` text for older screens.
- `advance_delivery`: on `on_the_way` generate code, store a hash only; customer reads the plain code via a security-definer function restricted to the order's customer. New `confirm_delivery(order_id, code)` checks hash, increments attempts (max 5), sets `delivered`, writes payout row and status history.
- Rider order query includes seller pickup info for sellers in that order (security-definer view/function, rider limited to assigned or pool orders).
- Map: `leaflet` loaded client-only on OpenStreetMap tiles; directions via `https://www.google.com/maps/dir/?api=1&destination=...` links; WhatsApp via `wa.me`.
- Tests: delivery code must match to deliver; attempts cap at 5; payout = 150 per delivered order; address combining.

## Review after build (next suggestions)
- Live rider location sharing and ETA for customers.
- Delivery fee by distance instead of flat fee.
- Seller pickup confirmation (seller confirms handover to rider).
- Real M-Pesa and rider payout reports for admin.
