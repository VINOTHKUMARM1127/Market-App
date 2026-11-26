# Market-App Provider

The Doorly Provider app is an Expo workspace for approved store owners and home-service providers. The current hosted experience is web. Seller and service-provider registrations use separate onboarding and operational screens.

[Project overview](../README.md) · [Backend](../supabase/README.md) · [Live Provider](https://market-app-provider.vercel.app/)

## Contents

- [Run locally](#run-locally)
- [Provider guide](#provider-guide)
- [Screens and routes](#screens-and-routes)
- [Architecture and integration](#architecture-and-integration)
- [Build and deployment](#build-and-deployment)
- [Testing and troubleshooting](#testing-and-troubleshooting)

## Run locally

Run these commands from the repository root using Node.js 24 and npm. Configure both variables after copying the template.

```bash
cd provider
npm ci
cp .env.example .env.local
```

| Variable | Required | Purpose | Safe example |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Yes | Shared project API and Auth | `https://example.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public client access | `YOUR_PUBLISHABLE_OR_ANON_KEY` |

Once the variables are set, start the app.

```bash
npm run web
```

Open the URL printed by Expo.

Pickup registration uses browser geolocation, a map pin or manual coordinates. The map uses OpenStreetMap data with OpenFreeMap styling on web. [Map configuration](src/constants/mapConfig.js)

## Provider guide

```mermaid
flowchart TD
    Session["Verified email session"] --> Registration{"Registration type"}
    Registration --> Store["Store and pickup details"]
    Registration --> Service["Service-provider record and categories"]
    Store --> Review["Admin approval"]
    Service --> Review
    Review -->|Approved store| Seller["Seller dashboard and orders"]
    Seller -->|Self-fulfilled| Inventory["Inventory and product requests"]
    Review -->|Approved service provider| Jobs["Assigned jobs and appointments"]
```

### Store owners

1. Request an email OTP and verify it. Register a store with its category, contact and pickup details. Admin approval is required before operational tabs appear. Use **Check approval status** after the administrator reviews it.
2. On **Dashboard**, review status and order summaries. **Commission** shows commission records and agreement information for the store.
3. For a self-fulfilled store, open **Orders** and select a pending order. Eligible paid or COD orders can proceed through confirmation, processing and **Ready for Pickup**. Pending orders can be rejected when the server allows it. Uncaptured online payment is gated at the backend.
4. Open **Inventory** to add an existing catalog item, change its listing price or availability and edit stock where the inventory fields are present. A new item request goes through **Request Product** and Admin review. **My Product Requests** shows request status. The master category and product catalog is managed in Admin.
5. Open **Profile** for account settings, notifications and **Business Profile**. Commission-only stores receive a narrower read-oriented workspace. The app does not show an Inventory tab for those stores.

### Service providers

1. Choose service-provider registration during onboarding and select the services offered. Wait for approval and reopen the app or check the registration status after review.
2. Open **Jobs** to see requests assigned to your provider record. Use the available actions to accept with a future appointment, decline, reschedule, release or complete a job. State and ownership checks run on the backend.
3. Refresh when a job changes externally. The service workflow tracks requests and appointments separately from product carts and online payment.

## Screens and routes

The [navigator](src/navigation/AppNavigator.js) chooses the route tree based on authentication, registration, approval and fulfillment mode. Shared and native screens are listed in [SellerTabs](src/navigation/SellerTabs.js).

| State | Web paths |
| --- | --- |
| Sign-in and verification | `/login`, `/verify` |
| Onboarding and review | `/setup`, `/setup/services`, `/approval` |
| Store dashboard and orders | `/`, `/commission`, `/orders`, `/orders/:orderId` |
| Self-fulfilled inventory | `/inventory`, `/inventory/add`, `/inventory/request`, `/inventory/requests` |
| Store profile | `/profile`, `/business`, `/notifications` |
| Approved service provider | `/jobs`, `/profile`, `/notifications` |

## Architecture and integration

- [App.js](App.js) starts the Expo app. [store/](src/store/) holds Redux Toolkit auth and seller state. [navigation/](src/navigation/) selects layouts by role and approval.
- [screens/](src/screens/) contains registration, seller and service jobs, profile and notifications. [components/](src/components/) provides map, form and loading components. [lib/](src/lib/) contains Supabase, upload, order and push helpers.
- React 19, React Native 0.86, Expo SDK 57, React Native Web, React Navigation 7 and Supabase JS 2 power the app.
- `register_as_store` and `register_as_service_provider` create their respective records. Store actions use `update_order_status`, `update_store_profile` and data from `orders`, `store_products`, `product_requests` and commission tables.
- Service actions use `update_service_job` or `change_service_appointment` with data from `service_requests` and `service_provider_categories`. RLS and RPC logic enforce ownership, approval and valid transitions.

## Build and deployment

```bash
npm run build:web
```

The output is `dist/`. Use `provider` as the Vercel root, configure its public variables, and keep [vercel.json](vercel.json)'s SPA fallback. The live Provider browser app deploys from `main`.

`npm run android` and `npm run ios` compile the Expo native targets with the applicable SDK or Xcode. [eas.json](eas.json) defines native profiles. These configurations establish available build paths. The linked deployment is the browser app.

## Testing and troubleshooting

- Use different test accounts for a self-fulfilled seller, commission-only seller and service provider. Check role selection, Admin approval, valid order transitions, inventory and appointment flows.
- If an account remains pending, verify approval in Admin and use the in-app refresh action. Stores and service providers require their own registration record as well as the Auth account.
- If a store has order visibility but no inventory controls, verify its fulfillment mode.
- The marketplace preparation migration supplies stock and scheduling fields. Older backends may expose fewer controls. Check the [backend deployment guide](../supabase/README.md#deployment-and-drift) before assuming a missing button is a UI issue.
- On Vercel, verify the project root and environment values before debugging deep links or connectivity. In-app notifications use database rows. Native push requires a supported development or production build and working notification backend.
- This app has no registered automated test command.
