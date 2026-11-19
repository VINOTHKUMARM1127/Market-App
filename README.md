# Erode Market

| Directory | App | Local command |
| --- | --- | --- |
| `customer` | Customer shopping and service requests | `npm run web` |
| `admin` | Catalog, fulfillment, staff, payments | `npm run dev` |
| `provider` | Seller fulfillment and service jobs | `npm start` |
| `delivery` | Driver onboarding, pickup, and handoff | `npm start` |
| `supabase` | Migrations, Edge Functions, and workflow checks | `npx supabase start` |

Use Node 24 and run `npm ci` in each app directory. Copy the app's `.env.example` to `.env.local` and supply the URL and publishable key for the intended Supabase environment. The customer and admin Vercel projects use `customer` and `admin` as their respective root directories. Put preview and production values in the corresponding Vercel environments.

## Test and release

1. From `supabase`, start a local Supabase stack or use an isolated staging project. Apply the migrations and run `psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/marketplace_workflows.sql` with a trusted local PostgreSQL connection. The SQL test rolls back its fixtures.
2. Use the Supabase Auth dashboard or an invitation to create the first administrator. Set the matching `public.users.role` to `super_admin` from the trusted SQL editor. Configure the Auth email OTP template to show the token and add the customer web and native OAuth redirect URLs for the environment.
3. Configure the Edge Functions with the project's Razorpay keys and webhook signing secret. Use test mode in staging. Store the staging project URL and worker token in Vault as `market_supabase_url` and `market_worker_token`. Set the same token as `MARKET_WORKER_TOKEN` in Edge Function secrets. Deploy `create-razorpay-order`, `verify-razorpay-payment`, `razorpay-webhook`, `process-refund`, `reconcile-razorpay-payments`, and `send-push-notification`. Register the webhook for captured payments.
4. Set up Cloudflare R2 with a dedicated private bucket for KYC. Set `R2_KYC_BUCKET_NAME` for `cloudflare-upload` and `kyc-doc-url`. Move existing KYC objects to the private bucket with the same object keys before switching the functions. Replace references to other legacy public URLs with their new private keys. Keep catalog assets in the public asset bucket.
5. Build admin with `npm run build` and customer web with `npm run build:web`. Use Expo development builds for device testing of Razorpay, background location, and push notifications. Provider and delivery Android projects are generated from their Expo configs. Confirm their package IDs against the existing store listings before creating signed EAS builds.
6. Test a COD order and a Razorpay test order through customer, provider or admin, and delivery. Verify pickup, OTP handoff, reorder and payment retry, cancellation, refund, and the inventory counts. Submit a service request, assign a provider, and verify decline, scheduling, and completion in both apps.
7. Review active demo products and publish only the intended catalog. Rotate any credentials distributed with the upload. Release the customer, admin, delivery client, and database together. The delivery client uses the new handoff function and customers use the new code endpoint after the migration.

The customer uses Geoapify tiles when `EXPO_PUBLIC_MAP_API_KEY` is configured and OpenStreetMap tiles during setup without that key. Configure the production tile key in the Vercel and Expo environments.
