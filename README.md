# Genius Events & Tours

Build with Node.js 22 or later using `node scripts/build.mjs`. Sites serves the generated Worker from `dist/server/index.js`. The tour copy, dates and photographs live in `public/`.

## Bachs checkout and ticket delivery

Set the following through the hosting environment's secret and configuration controls.

| Name | Value |
| --- | --- |
| `BACHS_API_KEY` | Bachs checkout-capable secret key. Use a sandbox key for testing. |
| `BACHS_WEBHOOK_SECRET` | Signing secret for the Bachs endpoint subscribed to `collection.succeeded` and `checkout.expired`. |
| `BACHS_TOUR_PRODUCTS` | JSON object keyed by tour ID. Each entry has `id` (the Bachs one-time product ID), `amount` (decimal string), `currency` (`NGN`), and `capacity` (positive integer). Use separate products for separate departures. |
| `RESEND_API_KEY` | Resend sending key. |
| `TICKET_FROM_EMAIL` | Sender on a verified Resend domain. |

Set the Bachs webhook URL to the publicly reachable site origin followed by `/api/webhooks/bachs`. Confirm each departure, date and price before mapping its product. Each checkout buys one admission. Bachs collects the buyer's email and the signed success notification triggers their ticket email. Link generation and email are unavailable for unconfigured departures. Use Bachs sandbox and a verified recipient to test the complete flow before enabling a live product. The owner-private deployment is for review.

Bookings use the Sites D1 binding `DB` and the migration in `drizzle/`. Sign-in uses Supabase traveler identities. After a signed payment event is verified, the owner's My Trips page offers the printable ticket. An expired checkout releases its seat. If a late payment arrives when the departure is full, the booking is flagged for manual reconciliation. Review Bachs webhook failures and resolve these payments before issuing an admission or refund.

## Run the downloaded source

1. Install Node.js 22.13 or newer.
2. Run `node scripts/build.mjs`.
3. Run `node scripts/preview.mjs` and open http://127.0.0.1:4173.

The local preview shows the public-facing tour experience with sales disabled. The production Worker handles Bachs checkout and ticket email. The source download requires a signed-in account matching the `SOURCE_DOWNLOAD_OWNER_EMAIL` hosting secret. Leave this setting empty to disable the download.

## Traveler sign-in

Traveler accounts use Supabase Auth. Set `SUPABASE_URL` to the HTTPS project origin and `SUPABASE_ANON_KEY` to the publishable or legacy anon key. Never use a service-role key. In Supabase Auth, set the site's public origin as Site URL and allow its exact `/auth/callback` URL. Enable Google with your Google OAuth credentials and authorize the Supabase project callback in Google Cloud. Enable email signups, configure production SMTP, and include `{{ .Token }}` in the email sign-in template for one-time codes. Test both methods before enabling Bachs. Existing ChatGPT ownership protection applies only to the source download.
