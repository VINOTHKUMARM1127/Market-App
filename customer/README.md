# Market-App Customer

Door2Life's storefront runs in the browser and as an Expo native app. It supports shopping, checkout, order tracking and service requests. Customers can see the catalog as guests and sign in for account actions.

[Project overview](../README.md) · [Backend](../supabase/README.md) · [Live Customer](https://market-app-customer.vercel.app/)

## Contents

- [Run locally](#run-locally)
- [Customer guide](#customer-guide)
- [Navigation](#navigation)
- [Architecture and integration](#architecture-and-integration)
- [Build and deployment](#build-and-deployment)
- [Testing and troubleshooting](#testing-and-troubleshooting)

## Run locally

From the repository root, using Node.js 24 and npm:

```bash
cd customer
npm ci
cp .env.example .env.local
```

Fill in `.env.local` with the following values.

| Variable | Required | Purpose | Safe example |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Yes | Supabase API and Auth origin | `https://example.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public application key | `YOUR_PUBLISHABLE_OR_ANON_KEY` |
| `EXPO_PUBLIC_MAP_API_KEY` | Optional | Geoapify address and tile access | `YOUR_PUBLIC_GEOAPIFY_KEY` |
| `EXPO_PUBLIC_ENABLE_CATALOG_GROUPS` | Optional | Catalog layout toggle. Grouped navigation is the default. | `true` |

Once the variables are set, start the app.

```bash
npm run web
```

Open the URL Expo prints, normally `http://localhost:8081`. Expo can select another port when a sibling app is running.

## Customer guide

1. Open **Home** to see featured products and categories. The mobile header expands at the top and pins a compact toolbar once you scroll. Tap the logo in the compact toolbar to return to the top, or use the mode button to switch between Products and Services.
2. Choose **Categories**, search products or stores, or open an item to see its price, images, variants and availability. Search supports section filters and sorting. Store selection changes the availability and price context.
3. Sign in with your email code or choose Google sign-in. Complete the profile when prompted. Open **Profile → Addresses** to save and select a delivery address. Use location permission, suggestions or a manually placed map pin. Confirm approximate suggestions at the exact delivery position.
4. Add items to the cart and review quantities. Switching to a different store or an incompatible category group can prompt you to clear the current cart. The app rechecks stock and price at checkout.
5. Select an address and payment method. Verified customers can use cash on delivery (COD). The server prices items, checks delivery coverage and calculates configured fees. Multi-section COD can create more than one order. Online checkout selects one section order at a time and opens Razorpay.
6. Open **Orders** and select an order to view its progress. The delivery code appears through the tracking flow once the backend allows it after pickup. Share it with the courier at handoff. Eligible orders offer review and reorder actions.
7. Switch to **Services**, select a service, complete the form and submit the request. Enter a preferred date as `DD/MM/YYYY` and a time as `HH:mm` if you want an appointment. View requests and status on the Service tab in Orders. Service inquiries use a separate flow from product checkout.
8. Use **Profile** for saved addresses, preferences, policy and support links, and account closure when its backend function is deployed. Open the bell for in-app notifications.

## Navigation

The exact browser paths are in [AppNavigator](src/navigation/AppNavigator.js). [Screen stacks](src/navigation/) also define native navigation.

| Area | Browser paths |
| --- | --- |
| Home and identity | `/`, `/login`, `/otp`, `/profile-setup` |
| Catalog and search | `/categories`, `/categories/browse/:categoryId`, `/category/:id`, `/products`, `/product/:id`, `/categories/product/:id`, `/search`, `/stores`, `/store/:storeId`, `/wishlist` |
| Services | `/services`, `/services/category/:categoryId`, `/services/request/:serviceId?`, `/categories/services/:categoryId`, `/categories/services/request/:serviceId` |
| Cart and payment | `/cart`, `/checkout`, `/payment/:orderId`, `/payment-pending/:orderId`, `/order-confirmation/:orderId` |
| Orders and messages | `/orders`, `/orders/:orderId`, `/orders/:orderId/track`, `/review/:orderId`, `/notifications` |
| Profile | `/profile`, `/addresses`, `/addresses/new`, `/language`, `/support`, `/contact`, `/privacy-security` |
| Policies | `/privacy`, `/terms`, `/refund-policy`, `/shipping` |

A fresh visit to `/otp` needs the active sign-in flow to supply the address. The linking formatter omits the email from the browser URL.

## Architecture and integration

- [App.js](App.js) loads fonts and mounts the Redux provider and navigation. [store/](src/store/) contains Redux Toolkit slices for auth, theme and catalog, cart, store context and wishlist.
- [screens/](src/screens/) contains the user-facing flows. [components/](src/components/) includes shared cards, layout, loading states and the cross-platform map.
- [lib/](src/lib/) contains the Supabase client, Razorpay adapters, catalog queries, cart validation, geocoding and error handling. The client uses PKCE and stores the session in browser local storage or Expo SecureStore on native.
- The stack uses React 19, React Native 0.86, Expo SDK 57, React Native Web, React Navigation 7, Redux Toolkit, Reanimated and Supabase JS 2.
- Customer data access combines RLS-filtered table queries and RPCs such as `list_products`, `get_catalog_tree`, `check_delivery_zone`, `place_market_checkout`, `get_delivery_code` and `change_service_appointment`. Razorpay and account closure go through [Edge Functions](../supabase/supabase/functions/README.md).
- Catalog images can be external R2 URLs. Address search uses configured Geoapify access with nearby locality hints and a Photon fallback. The Leaflet map can use OpenStreetMap tiles.

```mermaid
flowchart LR
    Screens["Customer screens"]
    Navigation["React Navigation"]
    Store["Redux Toolkit"]
    Helpers["Catalog, cart and payment helpers"]
    Supabase["Supabase JS client"]
    Screens --> Navigation
    Screens --> Store
    Screens --> Helpers
    Store --> Supabase
    Helpers --> Supabase
```

## Build and deployment

```bash
npm run build:web
npm run android
# On macOS with Xcode
npm run ios
```

The web build exports `dist/`. The native commands build and launch local development apps. A native development build is required for native Razorpay testing. [razorpay.web.js](src/lib/razorpay.web.js) loads the hosted checkout script on web.

Use `customer` as the Vercel root and set public variables for each deployment environment. [vercel.json](vercel.json) sets the build and output, SPA fallback, security headers and immutable Expo asset caching. The existing site deploys from `main`. [eas.json](eas.json) defines development, preview and production environments. Use the same variable names in the corresponding EAS environment.

Configure Auth's Confirm signup and Magic Link templates to include the numeric OTP token. Allow the deployed web origin and native callback in Auth Redirect URLs. The Google console's authorized redirect URI is the Supabase callback `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`. Review the Site URL as well because Supabase can use it when a requested redirect is outside the allowlist. See [Supabase Auth redirects](https://supabase.com/docs/guides/auth/redirect-urls).

### Google sign-in and signup

The customer app uses browser-based Supabase OAuth and PKCE. Use these production settings.

| Setting | Value |
| --- | --- |
| Google Web origin | `https://market-app-customer.vercel.app` |
| Google authorized redirect | `https://tgsatlsjbxdvcgadaqgh.supabase.co/auth/v1/callback` |
| Supabase Site URL and legacy web return | `https://market-app-customer.vercel.app/` |
| Web redirect | `https://market-app-customer.vercel.app/auth/callback` |
| Android and iOS redirect | `door2lifecustomer://auth/callback` |

Allow the final three URLs in Supabase Auth. Keep the Google client secret in Supabase. The web build uses HTTPS to exchange the code in the browser that started sign-in. Installed builds use the registered app scheme. Use a native development build for device testing. For local web testing, use a development project with the exact local origin and callback path, for example `http://127.0.0.1:8081/auth/callback`. Update the production origin in `src/lib/oauth.js` and the provider settings together when moving domains.

Run `npm test --prefix tests` and, after exporting customer web, `node tests/oauth.cjs` from the repository root. The latter intercepts network requests in Chrome. Real consent and a cold start on a phone still need a device and test accounts.

## Testing and troubleshooting

- On a test project, verify sign-in, responsive browsing, cart persistence, address checks, COD, Razorpay Test Mode, order tracking and service request history. Test keyboard and touch navigation in the compact header.
- Verify that the OTP email contains a numeric code. Auth may accept a request without proving inbox delivery. Review templates, SMTP and Auth logs for missing mail.
- If location fails, check browser secure context and permissions, map-provider access, and the delivery pin. The project can have pricing gaps even for addresses inside a zone.
- If Razorpay fails, check that test/live credentials, webhook secret and deployed function versions match. Never enter a real payment during a smoke test.
- Account closure and checkout guards were deployed to Supabase. Full policy copy still requires owner approval. See [release checks](../RELEASE.md).
- There is no registered automated test command. See the existing [design notes](docs/DESIGN_IMPLEMENTATION_NOTES.md), [web and Android report](docs/web-android-test-report.md) and [web compatibility report](docs/web-compatibility-report.md) for historical checks.
