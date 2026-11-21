# Doorly Provider Web App

The Expo web app serves store owners and service providers. After email OTP sign-in, users register a business and wait for staff approval. Approved store owners can view orders and commission details. Self-fulfilled stores can also update orders, manage inventory, and request new catalog products. Approved service providers can manage assigned jobs.

## Run locally

From `provider`, using Node.js 24:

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

Use the same Supabase environment as the admin and customer apps. Store registration captures pickup coordinates with browser geolocation, a map pin, or manual entry. The map uses OpenStreetMap data through OpenFreeMap. [Map configuration](src/constants/mapConfig.js)

## Build and host

Run `npm run build:web` from `provider` to export the static site to `dist/`. Use `provider` as the Vercel project root and set the public environment variables before the build. [vercel.json](vercel.json) also configures the `index.html` fallback so direct links such as `/orders` and `/inventory` can be refreshed.

## Check the provider flow

Register a seller and a service provider with separate test accounts. Approve each registration in Admin and use **Check approval status** in Provider. For a self-fulfilled store, test the order through **Ready for Pickup**, update stock or availability, and submit a product request. For a service provider, test declining a job, accepting a second job with an appointment time, and completing it.

Stock quantities and service job scheduling require the [marketplace preparation migration](../supabase/supabase/migrations/20261121155205_prepare_marketplace_release.sql). On the older schema, sellers can still update price and availability, and service providers can view their account and registered services.

[Navigation](src/navigation/) · [Source screens](src/screens/) · [Supabase backend](../supabase/README.md)
