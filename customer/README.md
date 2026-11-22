# Erode Market Customer

The Expo customer app supports product browsing and search, a cart, COD and Razorpay checkout, order tracking, and service requests. It runs on web and on native devices.

## Run locally

From `customer`, using Node.js 24:

```bash
npm ci
cp .env.example .env.local
```

Set these values in `.env.local` before starting Expo.

```dotenv
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```

Run `npm run web` and follow the output in the terminal.

| Optional variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_MAP_API_KEY` | Enables Geoapify tiles and address lookup. Without a key, the app can suggest supported localities and search the local area through Photon. Confirm the exact address using the map pin. |
| `EXPO_PUBLIC_ENABLE_CATALOG_GROUPS` | Enables grouped catalog navigation by default. Set to `false` to use the legacy section navigation. |

Use the numeric token in both the Confirm signup and Magic Link templates for email OTP.

In Supabase Authentication URL Configuration, set the production Site URL to `https://market-app-customer.vercel.app`. Add that exact web origin and the native callback generated for `auth/callback` to the Redirect URLs. Supabase falls back to the Site URL for a redirect that does not match the allowlist. In Google Cloud, the OAuth authorized redirect URI is the Supabase project Auth callback at `https://<project-ref>.supabase.co/auth/v1/callback`.

## Build and host

- `npm run build:web` exports the browser app to `dist/`. On Vercel, use `customer` as the project root and set the public variables for each environment. [vercel.json](vercel.json) specifies the build, output, and route fallback.
- `npm run android` builds and runs Android using the local Android SDK. `npm run ios` uses Xcode on macOS. Use a native development build for Razorpay and other device integrations.

## EAS environments

Each build profile selects its named EAS environment. Configure the same public variable names in the matching EAS environment settings.

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_MAP_API_KEY` (optional)
- `EXPO_PUBLIC_ENABLE_CATALOG_GROUPS` (optional)

## Check the customer flow

Browse and search the catalog at phone and desktop widths, then add an item to the cart, select an address, and place a COD order. Repeat checkout with Razorpay test credentials in staging. After the driver marks pickup complete, use order tracking to retrieve the delivery code. Submit a service request and check its status after staff assign a provider.

[Source screens](src/screens/) · [Navigation](src/navigation/) · [Catalog and web notes](docs/) · [Supabase backend](../supabase/)
