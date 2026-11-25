# Order tracking for customers + new-order alerts for sellers

## What you will get
- **My Orders page** (`/orders`, signed-in): every purchase the customer made, with status, items, M-Pesa reference and the live timeline (Paid → Ready → Picked up → On the way → Delivered). Updates live without refreshing.
- **Order details page** (`/orders/<id>`): full timeline, rider name/phone once assigned, delivery location.
- **"My Orders" link** in the header and a "Track order" button after checkout.
- **Seller alerts**: when an order includes a seller's product, the seller gets
  - an instant pop-up + bell badge in the Seller panel (live),
  - a "New orders" list where they mark their items ready,
  - an email to the seller's account email.
- Checkout will require signing in so each order belongs to a customer.

## Technical details
- Move orders from the browser-only demo store to Cloud: `orders`, `order_items` (seller_id per line), `order_status_history`, `notifications` tables with GRANTs + RLS:
  - customers read own orders; sellers read orders/items containing their products and update only their items' ready flag; admins read all.
- `placeOrder` becomes an authenticated server function: validates cart against Cloud products/stock, decrements stock, writes order + items + history, inserts a notification per seller, sends a "new order" app email per seller (scaffold app email templates; needs an email domain — falls back to in-app alerts until set up).
- Mark-ready via a security-definer function that advances the order to "ready" when all sellers are ready.
- Realtime on `notifications` (filter by user) and order status for the tracking page, subscribed in `useEffect` with cleanup.
- Simulated M-Pesa stays in `src/lib/mpesa.ts`. Delivery/admin panels read Cloud orders read-only for now; rider workflow stays in a later step.
- Tests: order total = items + delivery fee 200; order becomes ready only when every seller marks ready.
