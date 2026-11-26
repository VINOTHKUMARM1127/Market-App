# Market-App

![React 19](https://img.shields.io/badge/React-19-61DAFB) ![Expo SDK 57](https://img.shields.io/badge/Expo-SDK%2057-000020) ![Supabase](https://img.shields.io/badge/Backend-Supabase-3ECF8E)

Market-App is the Door2Life marketplace for local product delivery and service requests. Customers can browse a catalog, order from local stock, track deliveries and request home services. The four applications share one backend so sellers, couriers and staff can work on the same orders and requests.

The platform addresses a local operations problem. Store listings and pricing, customer checkout, dispatch, and support staff need a consistent record of who's responsible at each step. For example, a customer can buy groceries from a participating store, a seller can prepare the order, and a courier can complete the handoff using the customer's delivery code. A home-repair inquiry follows a separate request and appointment flow.

[GitHub repository](https://github.com/VINOTHKUMARM1127/Market-App) · [Customer](https://market-app-customer.vercel.app/) · [Admin](https://market-app-teal.vercel.app/) · [Provider](https://market-app-provider.vercel.app/)

## Contents

- [Project highlights](#project-highlights)
- [Technology stack](#technology-stack)
- [System architecture](#system-architecture)
- [Application modules](#application-modules)
- [Application workflow](#application-workflow)
- [How to use the apps](#how-to-use-the-apps)
- [Repository layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Installation and local development](#installation-and-local-development)
- [Environment variables](#environment-variables)
- [Database overview](#database-overview)
- [Security](#security)
- [Live apps and deployment](#live-apps-and-deployment)
- [Testing guide](#testing-guide)
- [Troubleshooting](#troubleshooting)
- [Development status and limitations](#development-status-and-limitations)
- [Contributing](#contributing)
- [Author and license](#author-and-license)

## Project highlights

- Four user experiences share Supabase Auth, PostgreSQL, PostgREST, Realtime and Edge Functions.
- Customers browse products or local stores, manage a cart, check delivery coverage, pay with eligible COD or Razorpay, and track orders. They can also submit service inquiries and follow their status.
- Store partners register for approval. Self-fulfilled sellers manage inventory and prepare orders. Service providers handle assigned jobs and appointment actions.
- Delivery partners register for approval, share location, accept eligible assignments, complete pickup and verify a code at handoff.
- Admin handles approvals, catalog management, fulfillment, zone pricing, finance and configurable forms. The data model distinguishes administrators, telecalling staff, customers, store owners and delivery partners. Service-provider access also depends on an approved provider record.

## Technology stack

| Layer | Admin | Customer | Provider | Delivery |
| --- | --- | --- | --- | --- |
| UI | React 19, Vite 8 | Expo SDK 57, React 19, React Native 0.86, React Native Web | Expo SDK 57, React 19, React Native 0.86, React Native Web | Expo SDK 57, React 19, React Native 0.86, React Native Web |
| Navigation | React Router 7 | React Navigation 7 | React Navigation 7 | React Navigation 7 |
| State and appearance | React context and local state, Tailwind CSS 3, Recharts | Redux Toolkit, React Native StyleSheet, Reanimated | Redux Toolkit, React Native StyleSheet, Reanimated | Redux Toolkit, React Native StyleSheet, Reanimated |
| Auth | Supabase Auth email/password | Email OTP and Google OAuth through Supabase Auth | Supabase Auth email OTP | Supabase Auth email OTP |
| Maps and devices | Leaflet and React Leaflet | Expo Location, Leaflet map, Geoapify and Photon lookup | Expo Location, OpenFreeMap and OpenStreetMap-based map components | Expo Location, Task Manager and OpenStreetMap-based map components |
| Tooling and delivery | npm, Oxlint, Vercel | npm, Metro, Vercel web and EAS profiles | npm, Metro, Vercel web and EAS profiles | npm, Metro, Expo dev builds and EAS profiles |

Supabase JS 2 connects the clients to the shared backend. PostgreSQL stores application data and rules. Edge Functions run in Deno. Cloudflare R2 stores media and KYC files, Razorpay handles online payments, and native notification code integrates with Expo push.

## System architecture

```mermaid
flowchart LR
    C["Customer"]
    A["Admin"]
    P["Provider"]
    D["Delivery"]
    API["Supabase API and RPCs"]
    Auth["Supabase Auth"]
    Edge["Supabase Edge Functions"]
    DB["PostgreSQL"]
    RT["Supabase Realtime"]
    Files["Cloudflare R2 file storage"]
    Pay["Razorpay"]
    Push["Expo Push API"]
    C --> API
    A --> API
    P --> API
    D --> API
    C --> Auth
    A --> Auth
    P --> Auth
    D --> Auth
    C --> Edge
    A --> Edge
    P --> Edge
    D --> Edge
    API --> DB
    Auth --> DB
    Edge --> DB
    DB --> RT
    RT --> C
    RT --> A
    RT --> D
    Edge --> Files
    Edge --> Pay
    Pay --> Edge
    Edge --> Push
```

The apps exchange state through the backend. The Admin console can update an order via an authorized RPC, and the Customer or Delivery app can see the resulting state through allowed reads or Realtime. External integrations that need provider credentials run server-side.

## Application modules

| Module | Responsibilities | Guide |
| --- | --- | --- |
| Admin | Staff login, approvals, catalog, orders, dispatch, provider records, pricing, reports and finance | [Admin README](admin/README.md) |
| Customer | Storefront, addresses, carts, checkout, payments, tracking and service requests | [Customer README](customer/README.md) |
| Delivery | KYC onboarding, location sharing, delivery jobs, pickup, completion and earnings history | [Delivery README](delivery/README.md) |
| Provider | Seller or service-provider onboarding, inventory, store order management, commissions and assigned jobs | [Provider README](provider/README.md) |
| Supabase | Auth-linked schema, RLS, triggers, RPCs, deployment configuration and integrations | [Backend README](supabase/README.md) |

## Application workflow

### Products and delivery

```mermaid
flowchart TD
    Login["Sign in and complete profile"] --> Browse["Choose store, products and variants"]
    Browse --> Cart["Review cart and delivery address"]
    Cart --> Checkout["Server creates eligible order and confirms totals"]
    Checkout --> Payment{"Payment method"}
    Payment -->|COD| Confirm["Eligible order proceeds"]
    Payment -->|Razorpay| Capture["Verify gateway capture"]
    Capture --> Confirm
    Confirm --> Prepare["Owner stock or authorized seller prepares order"]
    Prepare --> Ready["Ready for dispatch"]
    Ready --> Assign["Assigned or claimed by an eligible courier"]
    Assign --> Pickup["Courier collects and tracks delivery"]
    Pickup --> Code["Customer shares delivery code at handoff"]
    Code --> Complete["Backend completes delivery and records the result"]
```

1. A customer requests an email OTP or starts Google sign-in. Supabase returns a session after successful authentication. The app loads the linked public profile and prompts for any required profile setup.
2. The customer browses the published catalog or chooses a store context. Cart lines carry product, variant and store context when applicable. Checkout groups items as required.
3. `place_market_checkout` validates the user, address and cart, uses server pricing, checks delivery coverage, and prevents duplicate submissions with a request ID. Verified customers are eligible for COD. The online UI pays one section order at a time.
4. For Razorpay, the create-order function uses the persisted amount. Verification and the signed webhook can confirm captured payments. Pending online payments cannot be manually advanced through an operation gated on capture.
5. The authorized seller or owner-stock operator prepares the order. The assignment path can be manual or through the eligible driver pool. Store fulfillment mode and courier visibility settings affect who can handle it.
6. The driver advances through pickup and transit. The customer follows progress in Orders. Once the backend allows it, the customer can retrieve a delivery code. The courier enters it on handoff and the backend completes eligible orders and records delivery-related financial state.
7. Admin can inspect and manage supported operations throughout the workflow. The console shows approvals, order history, payments, reports and configuration. Seller commission and settlement records have separate finance screens.

See the [payment sequence](supabase/supabase/functions/README.md#payment-lifecycle) for the interaction between Customer, PostgreSQL, Edge Functions and Razorpay.

### Services

```mermaid
sequenceDiagram
    actor Customer
    participant DB as Supabase
    actor Staff
    actor Provider
    Customer->>DB: Submit service inquiry and contact details
    Staff->>DB: Review and assign eligible request
    Provider->>DB: Accept with an appointment or decline
    DB-->>Customer: Updated request status on read
    Provider->>DB: Complete eligible work
```

Service forms use stored field configuration. A service request may carry an appointment preference. The service-provider screen supports eligible acceptance, rescheduling, release and completion. The customer checks the Service tab in Orders. This workflow does not collect Razorpay cart payment.

## How to use the apps

### Customers

Open the live store. Browse **Home**, **Categories** or **Search**, open a product and select its size or variant. Sign in, choose a delivery address, review the cart and place an eligible order. View an order through **Orders** and share the delivery code with the courier at handoff. For a repair or other service, switch to **Services** and submit the service form. [Customer guide](customer/README.md#customer-guide)

### Providers

Sign in with email, choose the seller or service-provider onboarding path, submit registration and wait for approval. Self-fulfilled sellers use **Orders** to prepare eligible orders and **Inventory** to manage listings. Service providers use **Jobs** to handle assigned service requests. Commission-only stores have a narrower workspace. [Provider guide](provider/README.md#provider-guide)

### Delivery partners

Verify your email, submit registration and KYC, and wait for approval. Go online with location permissions enabled, open **Orders**, and accept an eligible delivery. Use the active delivery screen for pickup and transit, then enter the customer's code. **Earnings** shows completed-delivery amounts and history. [Delivery partner guide](delivery/README.md#delivery-partner-guide)

### Administrators and staff

Sign in with a staff email and password. Administrators can approve providers and drivers, configure inventory and delivery rules, and manage orders from the operations menu. Telecalling staff use eligible service, workforce and call-log screens. [Administrator guide](admin/README.md#administrator-guide)

## Repository layout

```text
Market-App/
├── README.md
├── admin/
│   ├── src/                 React routes, layouts, contexts, pages and components
│   ├── package.json
│   └── vercel.json
├── customer/
│   ├── App.js
│   ├── src/                 Navigation, screens, UI, Redux, and integrations
│   ├── docs/                Design and compatibility notes
│   ├── app.json
│   ├── eas.json
│   └── vercel.json
├── delivery/
│   ├── App.js
│   ├── src/                 Authentication, onboarding, dispatch and location
│   ├── app.config.js
│   └── eas.json
├── provider/
│   ├── App.js
│   ├── src/                 Store onboarding, inventory, orders and service jobs
│   ├── app.config.js
│   ├── eas.json
│   └── vercel.json
└── supabase/
    ├── docs/                Schema data dictionary
    ├── schema.sql           Empty historical placeholder
    └── supabase/
        ├── config.toml
        ├── migrations/
        └── functions/
```

Each frontend has its own npm manifest and lockfile. Install and build from the specific application directory. The tree omits generated output and dependency directories.

## Prerequisites

- Git, a Node.js 24 runtime and npm. Customer declares Node.js 24 or newer.
- An authorized disposable Supabase project configured for the workflows you intend to test. Docker and the Supabase CLI are required for a local backend stack.
- Android Studio and Android SDK for Android native builds. Xcode on macOS for iOS. Use a real device for background location and push checks. EAS accounts and project permissions are needed only for EAS builds or distribution.
- Auth SMTP/templates and, for Google, an OAuth client and redirect allowlist. R2 access for uploads and Razorpay Test Mode credentials for payment scenarios. These are separate from frontend dependencies.

## Installation and local development

1. Clone the repository. The current GitHub visibility requires repository access.

   ```bash
   git clone https://github.com/VINOTHKUMARM1127/Market-App.git
   cd Market-App
   ```

2. Set up or select an approved test backend. Review its migration history using the [backend setup and deployment guide](supabase/README.md#local-supabase). The checked-in migration chain has historical bootstrap dependencies. Confirm the baseline before trying a fresh local reset or applying changes. Seed files are versioned migrations rather than a separate tracked `seed.sql`.
3. Open one terminal per app. In each application directory, run `npm ci` and copy `.env.example` to `.env.local`. Fill the variables from the next section. Use the same test project for all four apps.
4. Start the required app with its command below. Expo ports can change when another app is already running. Native development builds connect to the Metro URL printed in the terminal.
5. Provision synthetic customer, store, courier and staff accounts as needed. Use the approved staff workflow in the [Admin guide](admin/README.md#run-locally). Verify the [test scenarios](#testing-guide) before generating a release build.

| App directory | Start | Typical entry | Build |
| --- | --- | --- | --- |
| `admin` | `npm run dev` | Vite URL, usually `http://localhost:5173` | `npm run build` |
| `customer` | `npm run web` or `npm start` | Expo browser URL or device development server | `npm run build:web`, or `npm run android` / `npm run ios` for native |
| `provider` | `npm run web` | Expo browser URL | `npm run build:web` |
| `delivery` | `npm start` for a native dev client or `npm run web` for browser UI | Expo server URL shown in the terminal | `npm run android` or `npm run ios`; `npx expo export -p android` for a JavaScript and asset export |

No app declares an npm test script. Admin defines `npm run lint`. Historical Supabase test scripts target configured services and require review before use.

## Environment variables

Use local or staging values for local development. Names beginning with `EXPO_PUBLIC_` and `VITE_` can be embedded in the frontend bundle. The examples below are placeholders.

| Name | Application | Required | Purpose | Safe example |
| --- | --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Admin | Yes | Supabase API and Auth origin | `https://example.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Admin | Yes | Public client key | `YOUR_PUBLISHABLE_OR_ANON_KEY` |
| `EXPO_PUBLIC_SUPABASE_URL` | Customer, Provider, Delivery | Yes for isolated development | Supabase API and Auth origin | `https://example.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Customer, Provider, Delivery | Yes for isolated development | Public client key | `YOUR_PUBLISHABLE_OR_ANON_KEY` |
| `EXPO_PUBLIC_MAP_API_KEY` | Customer | Optional | Geoapify lookup and tiles | `YOUR_PUBLIC_GEOAPIFY_KEY` |
| `EXPO_PUBLIC_ENABLE_CATALOG_GROUPS` | Customer | Optional | Enables grouped catalog navigation | `true` |
| `EXPO_PUBLIC_MAP_REFERER_URL` | Delivery | Optional | Map HTTP referer setting | `https://example.com/` |
| `SUPABASE_URL` | Edge runtime | For applicable functions | Supabase API origin | `https://example.supabase.co` |
| `SUPABASE_ANON_KEY` | Edge runtime | For caller validation | Client credential used with the caller's session | `YOUR_PUBLIC_CLIENT_KEY` |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge runtime | For privileged operations | Server-only Auth or database access | `SET_IN_SECRET_STORE` |
| `RAZORPAY_KEY_ID` | Payment functions | For online payments | Razorpay API identifier | `YOUR_TEST_KEY_ID` |
| `RAZORPAY_KEY_SECRET` | Payment functions | For online payments | API authentication and checkout signature verification | `SET_IN_SECRET_STORE` |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook | For webhook verification | Signing secret for incoming events | `SET_IN_SECRET_STORE` |
| `R2_ACCOUNT_ID` | R2 functions | For R2 | Identifies the R2 account | `YOUR_R2_ACCOUNT_ID` |
| `R2_BUCKET_NAME` | R2 functions | For R2 | Object bucket name | `example-test-bucket` |
| `R2_ACCESS_KEY_ID` | R2 functions | For R2 | Signing credential | `SET_IN_SECRET_STORE` |
| `R2_SECRET_ACCESS_KEY` | R2 functions | For R2 | Signing secret | `SET_IN_SECRET_STORE` |
| `R2_PUBLIC_URL` | R2 functions | For public media | Public base URL for eligible files | `https://media.example.com` |

Delivery has a compiled Supabase fallback. Explicit environment settings are important to keep test actions away from hosted data. See the [function environment guide](supabase/supabase/functions/README.md#environment-variables).

## Database overview

The application profile relates to the Supabase Auth user. Catalog groups contain sections and nested categories. Store listings associate catalog products with stores. Orders have item, payment, status history and delivery records. Service requests connect customers with eligible assigned providers. The [data dictionary](supabase/docs/README.md) lists the application tables, columns and keys.

```mermaid
erDiagram
    USERS o|--o{ STORES : owns
    USERS ||--o{ ORDERS : places
    STORES ||--o{ STORE_PRODUCTS : lists
    PRODUCTS ||--o{ STORE_PRODUCTS : supplies
    CATEGORIES o|--o{ PRODUCTS : groups
    PRODUCTS ||--o{ PRODUCT_VARIANTS : has
    ORDERS ||--o{ ORDER_ITEMS : contains
    ORDERS ||--o{ PAYMENTS : records
    ORDERS ||--o{ DELIVERY_ASSIGNMENTS : dispatches
    DELIVERY_PARTNERS ||--o{ DELIVERY_ASSIGNMENTS : handles
    USERS ||--o{ SERVICE_REQUESTS : submits
    SERVICE_PROVIDERS o|--o{ SERVICE_REQUESTS : handles
```

PostgreSQL RPCs and triggers enforce lifecycle and ownership decisions. RLS and column privileges constrain app access. Private tables hold delivery codes and internal checkout/payment state. Realtime publishes selected delivery, order and payment changes. Application files are stored in R2. [Backend details](supabase/README.md)

## Security

| Implemented in the repository | What it protects |
| --- | --- |
| Supabase Auth sessions and OTP or PKCE flows where configured | Identifies the signed-in user |
| Role and approval guards, RLS and column privileges | Limits client data access and sensitive profile writes |
| Stock, pricing, payment and status checks in server operations | Validates sensitive state transitions |
| Razorpay signature checks and server capture | Validates payment responses and webhook events |
| Presigned R2 uploads, private KYC read path in source | Moves provider credentials out of browser bundles |
| Customer Vercel security headers and native SecureStore | Adds browser response protections and native token storage in Customer |

A route guard is a user-interface condition. Row permissions and RPC validation are the authorization boundary. The review found a populated legacy delivery-code field with browser-role read privileges subject to RLS. Prioritize retiring its client access, hardening scheduled Edge authentication and R2 upload authorization, and removing fixed credentials from historical bootstrap workflows. [Backend security notes](supabase/README.md#security-and-troubleshooting)

## Live apps and deployment

| App | Existing web deployment | Configuration |
| --- | --- | --- |
| Customer | [Customer website](https://market-app-customer.vercel.app/) | Vercel root `customer`, `npm run build:web`, output `dist/` |
| Admin | [Admin website](https://market-app-teal.vercel.app/) | Vercel root `admin`, Vite build, output `dist/` |
| Provider | [Provider website](https://market-app-provider.vercel.app/) | Vercel root `provider`, `npm run build:web`, output `dist/` |
| Delivery | Native build workflow | Expo development commands and EAS profiles in [delivery/eas.json](delivery/eas.json) |

The three live websites responded during the documentation review on 26 November 2026. Their GitHub integration uses `main` for production. Set the relevant environment variables for Preview and Production before building. Keep the SPA rewrites in each Vercel project. Native build profiles are documented in the individual Expo guides. The repository includes historical design and test notes, with no tracked application screenshots identified in the source inventory.

Release SQL and Edge Functions through the [Supabase deployment workflow](supabase/README.md#deployment-and-drift). A successful frontend deploy does not migrate the database. Use metrics, Auth logs and upstream provider confirmations to verify the full release.

## Testing guide

1. Start the frontend against isolated data. Run the documented build command and use Admin lint when changing Admin source.
2. Test sign-in, redirects and permission denial for each role. Check that public clients cannot perform privileged mutations.
3. Place a disposable COD order. Verify server totals, eligibility, assignment, tracking, handoff and visible completion across the apps.
4. Exercise online orders with Razorpay Test Mode. Verify capture, webhook replay, rejected payments and refunds. Keep real payment and KYC data out of test runs.
5. Test the service workflow separately through customer submission, staff assignment and provider appointment actions.
6. Test Customer layouts on narrow and wide viewports. Test Delivery background tracking and push on a supported native build.

See the [Customer test notes](customer/README.md#testing-and-troubleshooting) and the [backend release guide](supabase/README.md#deployment-and-drift). There is no tracked CI test workflow or advertised full automated suite.

The documentation review on 26 November 2026 ran the Admin build and lint, Customer and Provider web builds, and the Delivery Expo web export with fixture client configuration. Admin lint exited successfully and reported existing warnings. Native device workflows, hosted mail/payment integration and an unmodified Supabase Docker reset were outside the executed checks.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `npm ci` fails | Use Node.js 24, run from the application's folder, confirm the lockfile exists and check disk space and registry access. |
| App cannot connect to Supabase | Check the exact URL and matching public key in the active environment. Restart the dev server after editing public variables. |
| OTP or Google login fails | Check numeric token templates, SMTP delivery, authorized callback/redirect URLs and Auth logs. Check the linked profile and role separately from Auth. |
| Seed or migration fails | Compare migration versions and dependencies on the target. Start with a disposable baseline and review the historical seed warning. |
| Web refresh produces a 404 | Check Vercel project root, output directory and SPA rewrite. |
| Address or delivery quote is missing | Check browser/device permissions, map provider access, exact pin, zone coverage and active pricing slabs. |
| Payment is pending | Check test/live key consistency, function versions, Razorpay event delivery and signature settings before attempting confirmation. |
| Native build fails to start | Check device or emulator connectivity, Metro output, SDK/Xcode setup and whether the installed app was built for this SDK. |

## Development status and limitations

The repository contains live web deployments and native build configurations. The documentation review did not certify production readiness.

- The hosted database is behind some migrations on `main`. The pending changes cover checkout minimum enforcement, missing fee reporting, a payment uniqueness index and account closure. The [deployment snapshot](supabase/README.md#hosted-snapshot-on-26-november-2026) identifies the versions.
- Full hosted Google sign-in, OTP inbox delivery, Razorpay Test Mode and native background tracking need end-to-end checks on their target environments. A launch or export check does not establish those integrations.
- Some delivery distances lack pricing rules. Set approved rates or explicitly configured free slabs. Policy screens contain placeholder text requiring owner review.
- Remaining improvements include a reproducible sanitized migration baseline, an automated role-and-payment regression suite, and security hardening of maintenance ingress and storage access. These are recommendations.

## Contributing

Open a branch for the change, keep app and backend changes scoped, and include a concise test summary in the pull request. Document required environment names and migration order. Use dummy values and isolated data. Ask maintainers before applying changes to shared infrastructure, releasing Edge Functions or triggering production deployments.

## Author and license

Maintained by VINOTHKUMARM1127. The repository has no root license declaration. The [Customer folder contains an Expo MIT notice](customer/LICENSE). That file does not establish a repository-wide license. [GitHub repository](https://github.com/VINOTHKUMARM1127/Market-App)
