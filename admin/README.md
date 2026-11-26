# Market-App Admin

The Admin console is the browser workspace for marketplace operations. Administrators manage catalog, fulfillment, approvals, pricing and reporting. Telecalling staff use the requests and call-log screens for their assigned work.

[Project overview](../README.md) · [Backend](../supabase/README.md) · [Live Admin](https://market-app-teal.vercel.app/)

## Contents

- [Run locally](#run-locally)
- [Roles and screens](#roles-and-screens)
- [Administrator guide](#administrator-guide)
- [Architecture and integration](#architecture-and-integration)
- [Build and deployment](#build-and-deployment)
- [Testing and troubleshooting](#testing-and-troubleshooting)

## Run locally

Start in `admin/`. Use Node.js 24 and npm with the checked-in lockfile. The [backend guide](../supabase/README.md#local-supabase) explains how to select a development project and provision staff access.

```bash
cd admin
npm ci
cp .env.example .env.local
```

Fill in `.env.local` with the following values.

| Variable | Required | Purpose | Safe example |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes | API and Auth origin shared with the other apps | `https://example.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Yes | Public client key | `YOUR_PUBLISHABLE_OR_ANON_KEY` |

Once the variables are set, start the app.

```bash
npm run dev
```

Open the Vite URL printed in the terminal, normally `http://localhost:5173`.

## Roles and screens

Admin uses email and password through Supabase Auth. [AuthContext](src/contexts/AuthContext.jsx) loads the user's profile and limits the password sign-in form to `super_admin` and `telecalling` accounts. The sidebar and route guards control navigation. Supabase RLS and RPC checks enforce authorization at the data layer. Staff access to service and workforce requests depends on backend policy and category assignments.

| Area | Browser paths | What the console provides |
| --- | --- | --- |
| Sign-in and dashboard | `/login`, `/` | Staff login, overview, activity, order counts and revenue by section |
| Orders and requests | `/orders`, `/orders/:id`, `/orders/product-requests`, `/orders/service-requests`, `/orders/workforce-requests` | Review and update eligible statuses, assign dispatch, manage service and workforce cases |
| Stores and partners | `/stores`, `/stores/new`, `/stores/approvals`, `/stores/:id`, `/services/approvals`, `/delivery`, `/delivery/approvals`, `/delivery/:id` | Register or review stores, set fulfillment and delivery modes, review service providers and delivery KYC |
| Catalog and marketing | `/catalog/categories`, `/catalog/products`, `/catalog/provider-requests`, `/marketing/banners`, `/marketing/reviews` | Manage category hierarchy, products and variants, provider product requests, banners and reviews |
| People and staff | `/customers`, `/customers/:id`, `/telecalling`, `/telecalling/call-logs` | Inspect customer records and verification, create staff accounts, review call logs |
| Geography and settings | `/geography/zones`, `/geography/pricing`, `/settings`, `/settings/admin-store-location`, `/settings/warehouse`, `/settings/form-fields`, `/settings/themes` | Configure locations, pricing, settings, form fields and themes |
| Finance and reports | `/finance/commissions`, `/finance/commissions/:id`, `/finance/settlements`, `/finance/payments`, `/reports/revenue`, `/reports/stores`, `/reports/customers`, `/reports/delivery` | Commission agreements, settlement and payment records, revenue and performance reports |

The [route map](src/App.jsx) defines route access. The [sidebar](src/layouts/AdminLayout.jsx) exposes actions for the signed-in role. Several order paths share an outer authenticated guard and rely on the database for row access and allowed actions. Restored sessions use that outer guard. Consistent staff-role validation at the route boundary is a recommended improvement.

For an isolated project's first administrator, an authorized backend operator can provision an email-confirmed test account using the Auth Admin API and the trusted `marketplace_staff` app metadata handled by the [staff provisioning trigger](../supabase/supabase/migrations/20261121155205_prepare_marketplace_release.sql). Set the role to `super_admin` and supply an empty categories array. Keep the password and administrative credential outside Git. Once an administrator exists, use **Staff Accounts** in the console to add other staff and telecalling category assignments.

## Administrator guide

1. Sign in with an existing staff account. The dashboard lists recent activity and key counts. Its total revenue uses delivered-order merchandise subtotals. Use the finance and report screens for their separate fee and settlement breakdowns.
2. Review pending registrations from Store Approvals, Service Provider Approvals and Delivery Approvals. Verify delivery documents before making a KYC decision. Private R2 document previews depend on the `kyc-doc-url` function.
3. Set up the catalog through Categories and Products. Manage variants from the product workflow. Review submitted provider product requests before adding products to the catalog.
4. Configure a warehouse or pickup location, delivery zones and distance-based price rules. Test an address against every relevant slab. Existing orders retain the amounts recorded when they were placed.
5. Open an order to review its items, payment and handoff. Product Requests shows **Awaiting payment** until an online payment is captured. Move ready orders through the applicable delivery assignment flow.
6. Use Service Requests to review and assign inquiries. Telecalling staff can work eligible requests and record calls. Providers manage their assigned service jobs in the Provider app.
7. Check Payments, Commissions, Settlements and Reports when reconciling operations. The notification bell lists and marks the signed-in user's notifications as read.

## Architecture and integration

| Area | Source and technology |
| --- | --- |
| App and routes | [main.jsx](src/main.jsx), [App.jsx](src/App.jsx), React 19, React Router 7, Vite 8 |
| Access and state | [contexts/](src/contexts/), React context and component state, Supabase JS 2 |
| Operational modules | [pages/](src/pages/) grouped by business area |
| Shared UI | [components/](src/components/), Tailwind CSS 3, Lucide, Recharts, Leaflet |
| Backend helpers | [lib/](src/lib/) and [hooks/](src/hooks/) for Supabase, uploads, signed KYC links and data fetching |

The console uses browser-safe credentials. Sensitive operations use backend checks, including `admin_update_order_status`, `assign_delivery_partner`, `release_delivery_assignment`, `admin_review_product_request`, `admin_override_verification` and `generate_settlement`. The staff creation function checks the caller's `super_admin` role. See [Edge Functions](../supabase/supabase/functions/README.md) for the hosted inventory and function dependencies.

## Build and deployment

```bash
npm run lint
npm run build
npm run preview
```

The Vite build is emitted to `dist/`. Use `admin` as Vercel's root directory, select Vite and configure both public variables before building. [vercel.json](vercel.json) routes browser deep links back to the app. The existing live site deploys from GitHub `main`.

## Testing and troubleshooting

- Test an administrator and a telecaller on a development project. Verify unauthorized users cannot perform privileged writes.
- Check a pending payment and a captured-payment fixture in Product Requests. Exercise order assignment and release with test data.
- If direct URLs return 404, check the host's SPA rewrite. If login succeeds but data is missing, inspect the profile role, RLS policy and request status.
- For failures opening KYC files, verify function deployment, R2 settings and key ownership. Use test documents.
- `lint` is an Oxlint command. This app has no registered automated test script.
- [create_admin.js](create_admin.js) is a historical provisioning helper with fixed sample credential values. Review it before use and keep it out of the browser. Prefer provisioning the first staff account through trusted Auth administration in a development project.
