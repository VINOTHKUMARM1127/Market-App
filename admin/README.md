# Erode Market Admin

The React and Vite dashboard is for marketplace staff. Administrators manage catalog and pricing, store and driver approvals, orders, service assignments, settlements, and staff access. Telecalling accounts have a restricted workflow.

## Run locally

From `admin`, using Node.js 24:

```bash
npm ci
cp .env.example .env.local
```

Set these values in `.env.local` before starting the server.

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```

Run `npm run dev` and follow the output in the terminal.

Sign in with the email and password of an Admin or Telecalling account. The app checks the corresponding `public.users.role` for `super_admin` or `telecalling`. For the first administrator, create the Auth user in Supabase and assign the matching profile the `super_admin` role from a trusted SQL session. Subsequent telecalling accounts can be created in the dashboard through the `create-staff-account` Edge Function.

## Build and check

- `npm run lint` runs Oxlint.
- `npm run build` creates the production site in `dist/`.
- `npm run preview` serves the built site locally.

In Vercel, use `admin` as the project root, the Vite preset, and `dist` as the output. Set both `VITE_SUPABASE_*` variables for the appropriate deployment environment. [vercel.json](vercel.json) serves `index.html` for routes such as `/orders`.

## Where to look

- [src/pages/](src/pages/) groups the dashboard screens by area.
- [src/App.jsx](src/App.jsx) defines routes and role checks.
- [src/lib/](src/lib/) contains the Supabase client and image helpers. Catalog image upload, protected KYC document access, and payment operations depend on the [Supabase backend](../supabase/README.md).

To check the dashboard in staging, sign in with both staff roles, approve a pending registration, trace a customer order through pickup, and assign a service request to an approved service provider.
