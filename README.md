# Pottery Rib Designer

This repository contains the custom pottery rib designer and a Vercel-compatible backend for secure Stripe Checkout sessions and webhook handling.

## Local front-end development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the Vite dev server:
   ```bash
   npm run dev
   ```
3. For local checkout testing, set `VITE_API_BASE_URL` to `http://localhost:3000` and run a local Vercel dev server or point the frontend at your deployed Vercel app.

## Required backend environment variables

Copy `.env.example` to `.env` and fill in real values for your environment.

### Local development
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_ID`
- `DATABASE_URL`
- `RESEND_API_KEY`
- `ORDER_NOTIFICATION_EMAIL`
- `FRONTEND_URL=http://localhost:5173`
- `ALLOWED_ORIGIN=http://localhost:5173`
- `VITE_API_BASE_URL=http://localhost:3000`

### Vercel preview / production
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_ID`
- `DATABASE_URL`
- `RESEND_API_KEY`
- `ORDER_NOTIFICATION_EMAIL`
- `FRONTEND_URL=https://quinncp.github.io`
- `ALLOWED_ORIGIN=https://quinncp.github.io`
- `VITE_API_BASE_URL=https://your-vercel-app.vercel.app`

### GitHub Pages frontend
The frontend defaults to the public API at `https://custompotteryrib.vercel.app`, so checkout works in local development without additional frontend configuration. Set `VITE_API_BASE_URL` only when testing against a different backend. If the deployed backend URL changes, update the fallback in `src/App.tsx` and the `Build site` step in `.github/workflows/deploy.yml`.

## Stripe setup checklist

1. Confirm the active product is `prod_VSy5UgpcPdCiie`.
2. Determine the actual Stripe Price ID for the product.
3. Verify the price is exactly `$20.00 USD`.
4. Configure the Vercel environment variables above.
5. Register the Stripe webhook endpoint with the following events:
   - `checkout.session.completed`
   - `payment_intent.payment_failed`
6. In test mode, confirm the checkout flow and webhook delivery before switching to live mode.

## Database schema

The SQL in [database/schema.sql](./database/schema.sql) defines the durable order structure needed to store the exact design and webhook metadata. Use it in Vercel Postgres or any compatible PostgreSQL instance.

## Test plan

### Design editor
- Default width, height, and handle positions match the required values.
- Width and height validate on input and on blur.
- Handle bounds reject out-of-range values.
- Near-flat or degenerate curves are rejected.
- Pointer and touch dragging keep the preview and model synchronized.
- Local storage persists valid designs and restores them on reload.
- Invalid stored values fall back to the default design.
- Reset clears validation, resets drag state, and saves the default design.
- The layout remains usable on mobile and desktop.
- No thickness field or export workflow is present.

### Payment and order fulfillment
- Valid design submission creates a Stripe Checkout session.
- Checkout cancellation returns the customer to the design page without deleting the local design.
- Successful payment updates the order record and emits a notification only after payment verification.
- Duplicate webhook deliveries are safe and idempotent.
- Notification retries are tracked without duplicating emails.

## Important notes

- Thickness is intentionally excluded from the design model, validation, local storage, and database schema.
- The backend never trusts client-provided amount, product, or price values. It validates the trusted Stripe Price ID on the server.
- A successful redirect is not proof of payment; payment is confirmed only after Stripe verifies it.
