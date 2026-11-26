# Market-App Delivery

Doorly Delivery is an Expo app for courier registration, approval, dispatch, pickup, customer handoff and earnings visibility. Use a native build to test permissions, background tracking and push notifications.

[Project overview](../README.md) · [Backend](../supabase/README.md)

## Contents

- [Run locally](#run-locally)
- [Delivery partner guide](#delivery-partner-guide)
- [Screens and permissions](#screens-and-permissions)
- [Architecture and integration](#architecture-and-integration)
- [Build and deployment](#build-and-deployment)
- [Testing and troubleshooting](#testing-and-troubleshooting)

## Run locally

Install Node.js 24 and npm. Use Android Studio with the Android SDK or macOS with Xcode to build a native development app.

```bash
cd delivery
npm ci
cp .env.example .env.local
```

Fill in `.env.local` before building.

| Variable | Required | Purpose | Safe example |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Yes for isolated development | Selects the backend. The existing client has a compiled project fallback. | `https://example.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Yes for isolated development | Public client key for the selected backend | `YOUR_PUBLISHABLE_OR_ANON_KEY` |
| `EXPO_PUBLIC_MAP_REFERER_URL` | Optional | Referer used by the map configuration | `https://example.com/` |

> [!IMPORTANT]
> Set both Supabase variables before running any test workflow. With them unset, the client can connect to its compiled hosted project. Use synthetic data and a separate backend for mutations.

For an Android development device, use your configured SDK and run:

```bash
npm run android
npm start
```

The Android command can start Metro itself. Run the second command when you need to restart Metro for an installed development build. On macOS, use `npm run ios` for iOS. For a browser UI check, use `npm run web` and open the URL printed by Expo.

The app uses OpenStreetMap tiles and has no required map key. See [map configuration](src/constants/mapConfig.js) and the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

## Delivery partner guide

```mermaid
flowchart LR
    Review["Verified delivery profile"] --> Online["Go online with location"]
    Online --> Pool["Eligible available job"]
    Pool --> Assignment["Accept assignment"]
    Assignment --> Pickup["Confirm pickup"]
    Pickup --> Handoff["Enter customer delivery code"]
    Handoff --> Complete["Completed delivery and earnings history"]
```

1. Verify your email OTP, complete Delivery Onboarding, and submit the requested contact, operating location and KYC documents. Wait for Admin approval. Follow any resubmission prompt for unclear documents or location.
2. Open **Home** and enable **Online** to share location. Allow foreground and, for background tracking, background location access. **Delivery Preferences** controls the search radius when the backend permits it.
3. Open **Orders** to see eligible available jobs. Open a job and choose **Accept** to claim it. You can leave an available job unclaimed. Dispatch visibility and eligibility can depend on fulfillment mode, readiness, payment, distance and store delivery network.
4. Review the pickup address and map in the assignment. After collection, advance through the available pickup and transit actions. Use the in-app or platform navigation controls where available.
5. At delivery, ask the customer for their delivery code. **OTP Confirmation** calls the confirmation RPC to validate the code and complete the assignment. The order and history are updated through the backend.
6. Return to **Home** for active or recent delivery information and open **Earnings** for completed-delivery amounts and history. This screen shows amounts and history. Follow your platform's payment procedures for remittance or payout.
7. Open **Profile** to manage available account or push settings. Notifications and foreground updates are separate from device push support.

## Screens and permissions

[DeliveryTabs](src/navigation/DeliveryTabs.js) and [AppNavigator](src/navigation/AppNavigator.js) define Expo screen names. This app has a native scheme, `doorlydelivery`. The main navigator does not define a public browser deep-link route map.

| Stage | Screens or tabs |
| --- | --- |
| Auth and onboarding | Login, Otp, DeliveryOnboarding, PendingApproval |
| Home | DeliveryDashboard, DeliveryPreferences, ActiveDelivery, OtpConfirm, Notifications |
| Jobs | AvailableOrders, AcceptOrder |
| Account | Earnings, Profile |

[app.config.js](app.config.js) declares foreground and background location, Android foreground service and location-service permissions, and camera access for document capture. Expo Image Picker also supplies photo and camera permission strings. Push notification registration needs device permissions and a compatible native build. Expo Go and browsers do not provide the same background behavior.

## Architecture and integration

- [App.js](App.js), [navigation/](src/navigation/), [screens/](src/screens/) and [store/](src/store/) form the Expo interface. React Native 0.86, React 19, Expo SDK 57, React Navigation 7 and Redux Toolkit drive the client.
- [lib/](src/lib/) includes Supabase, R2 upload and Expo push helpers. Expo Location and Task Manager handle background fixes. The client stores its Supabase session with AsyncStorage.
- `register_as_delivery_partner`, `nearby_available_orders`, `accept_delivery_order`, `update_delivery_search_radius`, `update_delivery_location`, `update_delivery_location_only` and `confirm_delivery` connect screens to Postgres.
- Status changes use eligible assignment updates. The backend enforces status, driver assignment and code validation. Realtime refreshes assignments and driver state. Timeout reconciliation checks whether an operation succeeded before asking the user to retry.

## Build and deployment

```bash
npm run android
npm run ios
npx expo export -p android
```

Use the Android commands on a configured Android development machine or the iOS command on macOS. The Android export bundles JavaScript and assets. An installable native build is created through the native toolchain or an EAS build. [eas.json](eas.json) defines development, preview, production and `production-apk` profiles. For example, on an authorized EAS project run `npx eas-cli build --platform android --profile production-apk`. Verify project ownership and credentials first.

The repository includes a browser start command for development. There is no Delivery Vercel project configuration checked into this folder.

## Testing and troubleshooting

- On a test account, exercise registration, Admin approval, online/offline status and location updates. Verify pool visibility, acceptance, pickup, transit and completion with a delivery code.
- Test background tracking and push on a real device with a development build. Confirm tracking stops when you go offline and test behavior after permissions are revoked.
- If jobs are missing, check approval, online status, radius, store network permissions, order readiness and payment.
- If a request times out, check the assignment state before retrying. The app includes a reconciliation helper for this case.
- If OTP delivery fails, verify the configured Auth templates and SMTP. This app has no registered automated test script.
