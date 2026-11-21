# Erode Market Supabase Backend

This folder contains the shared database, Edge Functions, integration checks, and catalog asset tools. Run Supabase CLI commands from the outer `supabase/` folder, which contains the nested [Supabase project config](supabase/config.toml).

| Path | Purpose |
| --- | --- |
| [supabase/migrations/](supabase/migrations/) | Schema, access policies, database functions, jobs, and seed data |
| [supabase/functions/](supabase/functions/) | Razorpay checkout and refunds, Cloudflare R2 assets and KYC, staff accounts, and push notifications |
| [tests/marketplace_workflows.sql](tests/marketplace_workflows.sql) | Workflow regression checks with fixtures rolled back at the end |
| [scripts/](scripts/) | Catalog inspection, image preparation, upload, and verification |
| [.env.example](.env.example) | Environment variable names for backend integrations |

## Local stack

Install Docker and use Node.js 24 with npm. From the outer `supabase/` folder, run:

```bash
npx supabase start
npx supabase status
```

Use the local API URL and publishable or anon key from the status output in the frontend `.env.local` files. Use a separate test environment if multiple apps or physical devices need to connect.

Set `LOCAL_DATABASE_URL` to the local database URL reported by `supabase status`. Once the migrations are in place, use a local `psql` client to run the SQL checks.

```bash
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/marketplace_workflows.sql
```

These checks cover permissions, order and payment workflows, the delivery code, and assigned service jobs. Use `npm ci` in this folder to install dependencies for the catalog scripts. [Supabase local development guide](https://supabase.com/docs/guides/local-development)

## Integration settings

- **Auth.** Configure email templates to send the OTP code and allow the customer web and native OAuth redirects for the intended environment. Create the first administrator in Supabase Auth, then grant the matching profile `super_admin` through a trusted SQL session.
- **Payments.** Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in Edge Function secrets. Use Razorpay test mode in staging and send captured-payment events to `razorpay-webhook`. The payment functions are `create-razorpay-order`, `verify-razorpay-payment`, `razorpay-webhook`, `reconcile-razorpay-payments`, and `process-refund`. Validate them together.
- **Scheduled workers.** Set `MARKET_WORKER_TOKEN` in Edge Function secrets. Store the same token in Vault as `market_worker_token` and the environment's Supabase URL as `market_supabase_url` for scheduled calls to payment reconciliation and `send-push-notification`.
- **Assets and KYC.** Configure the Cloudflare R2 credentials and public asset bucket from `.env.example`. Set `R2_KYC_BUCKET_NAME` to a dedicated private bucket for `cloudflare-upload` and `kyc-doc-url`. For an existing installation, move older KYC files to that bucket. Preserve object keys where possible and update references to legacy public URLs before switching functions. Keep catalog assets in the public bucket.
- **Credentials.** Keep `SUPABASE_SERVICE_ROLE_KEY`, payment secrets, worker tokens, and R2 credentials in the backend. Browser builds use only the Supabase project URL and publishable or legacy anon key.

## Release dependencies

1. Apply [marketplace preparation](supabase/migrations/20261121155205_prepare_marketplace_release.sql) and [payment preparation](supabase/migrations/20261121155713_prepare_marketplace_payments.sql). They add the new checkout, delivery handoff, service, and finance APIs while the older clients keep their existing checkout and delivery contracts. The preparation migration copies active delivery PINs to private storage and leaves the old PIN fields available during the transition.
2. Deploy `create-razorpay-order`, `verify-razorpay-payment`, `process-refund`, and `create-staff-account` after preparation. In Admin Payments, use **Refund Review** to find captured payments on cancelled orders. Use the intended Razorpay environment to test the payment and refund flows.
3. Configure the shared worker token in Edge Function secrets and Vault, then deploy `reconcile-razorpay-payments` and `send-push-notification`. Set up and verify private R2 KYC storage before switching document uploads and opening KYC reviews in the updated Admin app. Deploy `cloudflare-upload`, `kyc-doc-url`, and `razorpay-webhook` after verifying their environment configuration.
4. Release and verify the updated clients. In staging, check a COD order, a Razorpay test order, customer and driver handoff on a device, admin KYC review, and a service request from assignment to completion. [Preparation compatibility test](tests/marketplace_preparation.sql)
5. After the updated Customer and Delivery builds are in use, apply [finalization](supabase/migrations/20261121155820_finalize_marketplace_upgrade.sql). It removes the legacy PIN fields' values and disables older handoff endpoints. [Full workflow checks](tests/marketplace_workflows.sql)
