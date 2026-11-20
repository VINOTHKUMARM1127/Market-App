# Erode Market

Erode Market connects customers, store owners, service providers, delivery partners, and marketplace staff through four apps and a shared Supabase backend.

| Folder | What it does | Local command |
| --- | --- | --- |
| [Admin](admin/README.md) | Manage catalog, approvals, orders, service requests, staff, and payments | `npm run dev` |
| [Customer](customer/README.md) | Shop, check out, track orders, and request services | `npm run web` |
| [Provider](provider/README.md) | Register a business, manage seller orders and inventory, or take service jobs | `npm run web` |
| [Delivery](delivery/README.md) | Register as a driver, pick up orders, and complete handoffs | `npm run android` |
| [Supabase](supabase/README.md) | Postgres migrations, authentication, Edge Functions, and workflow tests | `npx supabase start` |

## Local setup

1. Use Node.js 24 and npm. Set up an isolated Supabase stack or use a shared staging project. The [backend README](supabase/README.md) covers local startup and test data.
2. From each app directory you need, run `npm ci` and copy `.env.example` to `.env.local`. Use the URL and publishable key from the same Supabase environment across the apps. The `*_ANON_KEY` variable names also accept a legacy anon key. Keep server credentials in the backend.
3. Open each app in its own terminal and run the command in the table. Open the URL the web dev server prints. Use a device build to test native payments, push notifications, and background location.
4. Use separate test accounts for customer, seller or service provider, delivery partner, and staff. Enable the email OTP template before testing customer, provider, or driver sign-in. Create the first administrator in Supabase Auth and set its marketplace profile role to `super_admin` from a trusted SQL session.

## How the apps connect

For an order, the customer checks out, the seller or admin prepares the order, and an approved delivery partner accepts or receives the assignment. After pickup the customer can retrieve the handoff code and share it with the driver to mark the order delivered.

For a service request, the customer submits a request, staff assign an approved service provider, and the provider can accept and schedule it, decline it, or mark an accepted job complete.

## Builds and release

| App | Build command | Output |
| --- | --- | --- |
| Admin web | `npm run build` | `admin/dist` |
| Customer web | `npm run build:web` | `customer/dist` |
| Provider web | `npm run build:web` | `provider/dist` |
| Delivery Android | `npx eas-cli build --platform android --profile production` | Android App Bundle from EAS |

Run build commands from the app directory. For the existing Vercel projects, use `admin`, `customer`, or `provider` as the project root. Set the matching public variables for Preview and Production before building. The Expo app directories each have EAS settings for the builds they support.

Validate the [backend workflow migration and integrations](supabase/README.md) in staging before releasing dependent clients. Verify a COD order and a Razorpay test order across customer, seller or admin, and delivery. Cover pickup, handoff code, reorder, retry, cancellation, refunds, and stock changes. Check service assignment, decline, scheduling, and completion with a provider account. Review the active catalog so the intended products and images appear in production.
