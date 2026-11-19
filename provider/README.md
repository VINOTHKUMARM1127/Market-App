# Doorly Provider Web App

From the `provider` directory, run `npm ci`, then `npm run build:web`. The static site is exported to `dist`. For local development, run `npm run web`.

Set these environment variables before building, or copy `.env.example` to `.env` for local development.

```dotenv
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```

Use the same Supabase project as the marketplace apps. Expo includes these variables in the browser bundle, so use the project's publishable or legacy anon key.

Use `provider` as the hosting project root and `dist` as its output directory. Serve `index.html` for browser routes such as `/orders` or `/inventory` so users can reload or open those links directly.

Stock quantities and service job scheduling require the marketplace workflow migration in the Supabase project. On older databases, providers can still manage inventory price and availability and view their service account.

The pickup location form supports browser geolocation and manual coordinates. The map uses OpenStreetMap tiles. Tile settings are in `src/constants/mapConfig.js`.
