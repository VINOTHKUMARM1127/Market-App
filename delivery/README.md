# Doorly Delivery App

The Expo delivery app handles driver registration, document submission, nearby orders, pickup, delivery confirmation, and earnings. Use a native build to verify background location, push notifications, camera access, and handoff on a device.

## Run locally

From `delivery`, using Node.js 24 and the Android SDK:

```bash
npm ci
cp .env.example .env.local
```

Set these values in `.env.local` before building or starting Expo.

```dotenv
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```

Run `npm run android` and follow the output in the terminal.

Use the same Supabase environment as Customer and Admin. A physical device must use a URL it can reach. The app uses OpenStreetMap tiles and supports setting `EXPO_PUBLIC_MAP_REFERER_URL` to your app's public URL. [Map configuration](src/constants/mapConfig.js)

Run `npm start` to reconnect an installed development build to Metro. Use `npm run ios` on macOS with Xcode, or `npm run web` to preview the browser screens.

## Device builds

From `delivery`, run one of these EAS commands with the linked Expo account.

| Target | Command |
| --- | --- |
| Android App Bundle | `npx eas-cli build --platform android --profile production` |
| Installable Android APK | `npx eas-cli build --platform android --profile production-apk` |

The build profiles live in [eas.json](eas.json). The Android application ID `com.doorly.delivery` is set in [app.config.js](app.config.js).

## Check pickup and delivery

1. Register a test driver, submit the required documents, and approve the driver in Admin. The upload and review flows require the private KYC bucket and corresponding Edge Functions.
2. Go online in an active delivery zone and accept a ready order, or have staff assign an order.
3. Mark pickup complete. Retrieve the delivery code from Customer order tracking, enter it in Delivery, and verify that the order becomes delivered and earnings are available.

[Navigation](src/navigation/) · [Source screens](src/screens/) · [Supabase backend](../supabase/README.md)
