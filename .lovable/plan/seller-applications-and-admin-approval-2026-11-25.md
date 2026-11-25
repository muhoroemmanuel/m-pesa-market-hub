# Seller applications and admin approval

## What changes
- Add a dedicated **Register as Seller** page for new and existing accounts, collecting account details, shop name, products sold, description, registration number, location, and business phone.
- Show pending and rejected application states. Rejected sellers can correct their details and apply again.
- Lock product creation and changes until an administrator approves the application; approval grants seller access automatically.
- Add a protected seller review queue to the admin panel with full application details, approval, rejection reasons, and suspension.
- Keep shopper checkout, simulated M-Pesa, delivery, order, and rider workflows unchanged.

## Security and data
- Extend seller records with application, contact, registration, and review details.
- Let applicants read only their own application and administrators review all applications.
- Handle submission and review in validated server calls; only a verified administrator can approve, reject, suspend, or grant the seller role.
- Enforce approval again in product database policies and server mutations so hiding buttons is not the only protection.

## Verification
- Add focused tests for application validation and approval requirements.
- Check the production build and test the registration-to-approval flow with temporary accounts where available, including mobile layout.
- The first real administrator role requires the account email requested in chat.
