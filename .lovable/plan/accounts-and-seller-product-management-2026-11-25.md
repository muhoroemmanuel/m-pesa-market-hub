# Accounts and seller product management

## What changes
- Add a responsive sign-in/create-account page with email and social sign-in, password recovery, and a return to the shop after successful login.
- Add secure account profiles and separate shopper, seller, delivery, and admin roles. Only shopper self-signup is enabled; seller access requires separate approval.
- Move seller product management to Lovable Cloud. Sellers can create, view, edit, and delete only their own products, including stock, price, category, image, and description.
- Show approved cloud products in the shop, while keeping orders, M-Pesa simulation, delivery, and admin workflows unchanged for the later phase.
- Make the header reflect the signed-in account and provide sign-out. Protect the seller page and show a clear message when a signed-in shopper has no seller access.

## Technical approach
- Add profile, role, seller, and product records with row-level access rules and automatic profile/shopper-role creation on signup.
- Use authenticated server functions for seller changes and a public read-only catalog function for the storefront.
- Preserve existing local order data for now; this phase does not migrate checkout or order fulfilment.
- Add focused tests for product validation and access rules, then verify signup/login, seller CRUD, shop display, mobile layout, and the production build.
