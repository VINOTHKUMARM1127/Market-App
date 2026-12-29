# Door2Life QA and implementation report

29 December 2026 · Updated source release · [Latest checked GitHub commit](https://github.com/VINOTHKUMARM1127/Market-App/commit/444d69c587e4ec59eced85b87fd8953e99d9fd90)

This report covers all 15 items in the pasted brief. The owner confirmed the PDF contains the same details. The findings combine the 25 December fixes with the dashboard and provider fixes on GitHub and the new changes in this ZIP. Browser tests used isolated local fixtures. Database checks used read-only queries. Google cancellation probes stopped before account sign-in.

## Release decision

**Keep checkout blocked in all unpriced ranges.** All three December 25 migrations are live. This update needs client builds only. The three Vercel projects reported success on commit 444d69c. Their public entry documents and JavaScript assets returned HTTP 200. The updated files in this ZIP have been tested locally. Hosted Google cancellation still redirects to localhost. Complete the URL settings below and the credential rotation in [RELEASE.md](RELEASE.md) before payment testing.

Seller stock and prices are independent per configured variant. Service earnings remain pending until the business supplies payment and commission terms. No prices, tax rates, profit formula or production records were changed.

## Changes since the 25 December review

| Area | What changed and why | Verification |
| --- | --- | --- |
| 01, 02, 07, 08, 11 · Customer language | Translated map failures, booking errors, sign-in messages and the stock warning while preserving the product name. Serialized language saves and checked the stored choice. A failed save now provides a retry message. | Simulated failed storage and rapid Tamil to English switches. Browser reload preserved Tamil and product text. |
| 03, 10 · Cart and Checkout | Fee errors had no retry action. Both screens now retry on tap and bound slow requests. Checkout selects a valid address when returning to checkout after removing the last address and adding a new one. Rechecking the address disables submission. Verification results from an old focus session are ignored. | A failed zone request on each page recovered to ₹119.60 after retry. Replacing an address and real purchases still need staging. |
| 04, 05, 13 · Services | The earlier review missed the active HouseService product. The parent page previously listed only its immediate children and direct offerings. All Cleaning now also lists descendant offerings with their owning category. Booking uses the category ID and carries the offering name into confirmation. | Live join verified Cleaning → Home Deep Cleaning → HouseService. Unit and browser checks exercise the parent view, correct booking route and back navigation. |
| 12, 14 · Admin | Recent Activity used a missing date formatter. An empty activity list hid this fault in the earlier test. The existing GitHub fix restores the import. | A populated activity row rendered its time. Twenty reloads passed, including a delayed profile response. |
| 06, 13–15 and order synchronization | Supabase can return an existing subscribed channel during asynchronous removal. The Provider fix gives each focus its own topic. Applied the same isolation to Admin, Customer and Delivery subscriptions, preserving filters and cleanup. | Tested delayed teardown, late events and overlapping focus. Browser testing used isolated sockets. Real cross-device event timing remains open. |
| Provider Orders and sign-in | Empty strings from conditional rendering could become text children of a View. Boolean conditions now guard login errors, messages and seller notes. | Dashboard and populated Orders opened at every width. Production browser checks do not establish whether a dependency still logs a pointerEvents warning in development. |

## Findings and changes

All paths in the file index below are relative to the source root. Each issue cites its main files. The full list includes language changes, setup files and tests. Database changes are identified as A, B and C in deployment order. An issue with no migration reference needs no new SQL. Live dependencies are specified for each issue.

### 01 · Customer Google sign-in — Requires External Configuration

The web client already used the origin. The native browser exchanged a code separately and checked conflicts after sign-in, while the web SDK detected callbacks automatically. Google authorization returned a 302 to accounts.google.com with the expected Supabase callback. In controlled cancellation tests with PKCE, the hosted customer origin, door2life.in and the application scheme all returned to http://localhost:3000/. The default redirect also returned there. The dashboard Site URL, redirect allowlist and Google console entries were not independently visible. A cancellation result does not establish what the success redirect will be.

LoginScreen, lib/oauth, lib/supabase and AppNavigator share one explicit PKCE handler. On December 29, cancellation for both the Vercel customer origin and the native scheme again redirected to localhost. Native Linking and the browser return share the same code exchange, including cold start. Web strips the callback from history. Production construction rejects insecure or loopback origins. Business email conflicts are checked on both paths before profile and cart restoration. Existing Redux request guards, profile setup and retry remain in place. A local test passed for development and production URLs, callback rejection, duplicate delivery and cancellation. Real Google accounts, email OTP and native return need the settings and tests below.

### 02 · Customer address search — Fixed – Requires Live Testing

The old lookup short-circuited on two known places and imposed a regional bounding box on its fallback. Selecting a result replaced typed address details. A previous Geoapify probe returned HTTP 401. The current development map key is blank, so this build uses the keyless fallback. A current Geoapify response could not be checked without a working key. Photon returned a namesake in Odisha for Karapadi and fuzzy suggestions for Kavilipalayam. It returned relevant results for Punjai Puliampatti and a PIN search. This explains why a name alone is insufficient.

lib/addressSearch, AddAddressScreen and LocationSelector now combine spelling references, district, village and postal fields with region-biased Indian results. Search and reverse lookup are cancellable with bounded waits. The existing debounce remains. A new selection supersedes pending GPS and lookup work. The original text, including house number, landmark and PIN, survives pin changes. Approximate results require a map tap to confirm. The Erode Karapadi marker is a documented quarry landmark, never a residence or village centre. Its source is the [Tamil Nadu Pollution Control Board report](https://tnpcb.gov.in/PDF/Citizen_corner/ph/EIARptEngMeenakshi12924.pdf). The app labels this reference and keeps delivery checks separate from saving.

Alias, invalid-coordinate, manual text preservation, no-match, abort and offline tests passed. No invalid or missing saved coordinates were found by the live range check. Provider and delivery use their own GPS helpers and do not use this village search. Real accuracy, permission denial, tile fallback and manual saves still need device checks. Replace the browser-safe map key or leave it blank for the keyless fallback.

### 03 · Cart, Checkout, Admin and Supabase pricing — Fixed – Requires Live Testing

Both screens already charged per order. Separate calculations, a stale fee window and sparse rate coverage could produce inconsistent displays. The live zone function chooses the nearest covering active centre using spherical distance, then a lower-inclusive and upper-exclusive slab. Both active zone centres returned in-range with null pricing. The merchandise minimum was ₹50. No separate tax setting or additional store-specific fee schedule was found.

| Zone | Distance | Live rate |
| --- | --- | --- |
| extra | 0 to under 1 km | Unpriced |
| extra | 1 to under 5 km | ₹30 plus 12% |
| extra | 5 to under 8 km | ₹60 plus 24% |
| extra | 8 through 22.5 km | Unpriced |
| Punjai puliampatti | 0 through 0.5 km | Unpriced |

CartScreen and CheckoutScreen use lib/quote with per-order rounding in paise and useDeliveryZone. COD includes each participating section. Razorpay handles the selected section. Item prices are the payable unit prices, so a discount already included in them is never deducted twice. No independent tax line is due under the inspected model. PricingRules and lib/pricing warn about gaps, inactive or absent coverage, overlap, missing charges or fees and bad ranges. The admin must explicitly enter a fee, including zero.

Checkout rechecks the zone, validates stock and passes an expected total for each order. Migration C compares it to the server result in the same transaction. The gateway already derives paise from total plus delivery_charge plus platform_fee. Tests passed for zero versus missing fees, single and split orders, server minimum, changed amount rollback and idempotent reuse. The browser fixture displayed ₹119.60 for ₹80 plus ₹30 plus ₹9.60. Test COD and Razorpay through the payment sandbox. Only an approved pricing change can open the uncovered areas.

### 04 · Customer service versus product workflow — Fixed – Requires Live Testing

Service actions existed but type metadata was missing in some projections. Legacy rows could reach the badge and product detail could send a product ID as a category fallback. ProductCard, ProductDetailScreen, category and home projections, productHelpers, cartValidation, availability and cartSlice now check types and stock before adding. Only physical, menu and weighted items enter the cart. Legacy service entries are ignored without deleting product rows. Booking receives the category ID. Vehicle inquiries keep their own action. The service form retains its in-flight guard, spinner and confirmation route.

Type and cart unit tests passed. Browser tests opened the leaf form with a separate physical cart. A real booking, rapid duplicate submission, vehicle follow-up and provider acceptance remain staging checks. No production booking was made.

### 05 · Customer service catalog — Fixed – Requires Live Testing

Home previously supplied a section ID as parent_id. The live Services section contained eight active roots and 37 active children with no mismatched parent sections. Cleaning has five children. Home Deep Cleaning has a direct product. A fresh product join found one active HouseService in Home Deep Cleaning. All Cleaning is the parent view label. No category or offering had to be created.

HomeScreen, ProductsServicesToggle, DesktopHeader, DesktopFooter, FloatingTabBar and AllCategoriesScreen now use category routes. useServices pages through active service categories and offerings. lib/services builds same-section relationships. ServiceCategoryScreen and ServiceSubcategoryScreen show roots, nested children or direct offerings, with search, skeletons and retry. A bookable leaf opens ServiceRequest without an empty level. Tree tests and local browser navigation passed. The customer app’s public query returned all 45 active categories and the HouseService offering through the deployed access policies. The installed native experience and a submitted booking still require controlled accounts.

### 06 · Delivery bottom navigation — Fixed – Requires Live Testing

The tab button's internal padding and the animated icon wrapper used the same vertical space as the label. DeliveryTabs now reserves icon height and derives bar height from bottom insets and scaled label size. AnimatedTabIcon limits overshoot and keeps its background still. DeliveryDashboardScreen uses normal content padding. The first authenticated fixture at 320 px exposed an 8 px collision. After reserving a minimum 32 px for the wrapper and accounting for the button padding, the final build passed 40 tab actions. Every width had four equal touch targets with vertical clearance between the icon and label. Physical gesture bars, iOS insets and large system text remain device checks.

### 07 · Customer and provider appointments — Fixed – Requires Live Testing

The live form still defines preferred_date and preferred_time as optional text. DynamicForm now uses the shared AppointmentPicker for that pair only, and ServiceRequestScreen reads the visible required fields. Customers can choose a stored address or type one. The shared calendar and time controls use DD/MM/YYYY, 24-hour IST and a UTC instant in the existing timestamptz columns. Both fields may be omitted in the current form. When an appointment is specified, a complete date and time are required. A date-only configuration retains the prior 09:00 default. Provider acceptance and rescheduling use the same conversions. OrdersScreen and Admin ServiceRequests show scheduled time first and preferred time otherwise. No form records were changed.

Leap day, invalid date, past minute and IST midnight tests passed. Chromium selected a date and 12:30, and the admin fixture rendered 29/02/2028 at 00:10 IST from a prior-day UTC instant. Test a real assignment and reschedule on separate devices. Keep the shared directory available to both Metro projects.

### 08 · Customer and provider inventory — Fixed – Requires Live Testing

Cards ignored owner zero stock. Some listing queries omitted quantity or pack fields, and the listing RPC could drop a configured store product when every pack sold out. Live checks found 23 zero-stock owner rows, no null owner quantities, 1,031 null store quantities and no configured store pack rows. A null store quantity retains the availability flag. It is distinct from zero.

Home, category, wishlist and detail views use productHelpers, ProductCard, availability, cartValidation and cartSlice. Sold-out details remain viewable. The selected pack must be active, priced and available. Owner stock is shared across packs, store pack inventory is separate. Cart checks on focus and shows an explicit remove action. The existing seller InventoryScreen already checks independent price and quantity and detects concurrent edits. Migration B keeps configured sold-out products visible and respects disabled store listings.

Tests passed for zero, untracked, disabled, mixed packs, all packs sold out, seller isolation, a quantity exceeding stock, changed prices, rollback and cancellation restoration. Production pack behavior and simultaneous checkouts from two independent clients have not been exercised. The existing conditional stock decrements remain authoritative.

### 09 · Customer My Reviews — Fixed – Requires Live Testing

The Reviews shortcut opened Orders. ProfileScreen, ProfileStack, AppNavigator and DesktopFooter now route to MyReviewsScreen. It uses the signed-in ID, deterministic 20-row pages with lookahead, product imagery, rating, comments, date, skeleton, empty and retry states. ReviewScreen still handles new reviews, reloading a delivered order owned by the session. The existing unique order/product/customer constraint and product-membership trigger remain. Migration A strengthens the insert policy. The current customer grants have no update or delete policy, so no edit or delete actions were exposed.

Chromium opened a review from Profile and the route regression passed. Local PostgreSQL rejected a different customer and a null product under RLS. Verify two live accounts, archived products and older pages on staging. Existing public review read access was preserved.

### 10 · Customer cart footer — Fixed – Requires Live Testing

The Cart route was missing from FloatingTabBar exclusions and Checkout used an absolute footer with a fixed scroll spacer. The Cart tab is now excluded even before nested state resolves. The mobile cart summary scrolls within available height. Checkout places its panel in normal layout with safe-area padding. Desktop retains the side summary. The current transaction screens have no inline text keyboard. Verify keyboard dismissal when returning from Add Address.

The browser checked both actions at all ten widths, including Tamil Place Order. It used Playwright actionability checks without placing paid orders. Test physical insets, long baskets, landscape and keyboard transitions on supported phones.

### 11 · Customer Tamil — Partially Fixed

The existing useSyncExternalStore and SecureStoreAdapter previously served a limited set of labels. lib/language now uses the Tamil dictionary with English source keys, positional values and English fallback. Screens, navigation, common components, dialogs, checkout, tracking, service forms and review controls subscribe to the existing store. No translation network service was added. User reviews, names, catalog content and approved policies remain as supplied.

Switching, immediate text updates, persistence after reload, dynamic interpolation, untouched product names and English fallback passed. A Tamil checkout action was checked at ten widths. Full visual and linguistic review is outstanding. Some composite messages, text supplied by administrators or external systems and unrecognized backend errors may still appear in English. Large-font and native Tamil shaping require review before claiming complete coverage.

### 12 · Admin session and sidebar — Fixed and Verified

AuthContext previously raced getSession against the auth listener and fetched profiles inside callbacks. It now relies on one auth stream, runs the permission read in a separate cancellable effect, gates access by exact ID and role and separates loading, denied, expired and retry states. Temporary failures cannot create a fallback admin. Same-ID token events do not restart dashboard loading. Telecalling staff see a restricted dashboard and their existing routes.

The local production build passed a password-login fixture, 20 consecutive reloads with one profile request each, a deliberately delayed load, network retry, logout, a sign-out during an outstanding read, an expired session and a protected direct URL as telecalling. This verifies the local lifecycle with controlled responses. Hosted accounts and actual token refresh remain release checks.

### 13 · Customer service back navigation — Fixed – Requires Live Testing

The old service mode changed global selection without creating a route. The decorative gradient already ignores pointer events. Services now has a real stack entry from Home, mobile tabs and desktop navigation. ServiceBack uses stack history, handles root Android back and supplies direct-entry fallbacks. Home restores products on focus. Category pushes keep prior screens and filters mounted.

Browser back passed from booking to category to service roots, and from Services to product Home. The route test covered nested and direct fallbacks. Check Android hardware back, native gestures, deep links and retained scroll with live catalogs.

### 14 · Admin merchandise sales — Fixed – Requires Live Testing

The old fallback paged orders but a sibling request failure suppressed the dashboard. Dashboard now isolates requests, labels all-time delivered merchandise, omits fabricated growth figures and distinguishes failure from zero. Migration A adds an authenticated, super-admin-only aggregate under RLS. The paged fallback is used only when PostgREST reports the RPC missing. Separate figures cover fees, delivery charges, partner earnings, commissions by direction, refunded payments and the pending settlement count. No net profit was inferred. Finance pages handle failed loads and approved stores. The existing RevenueReport groups by first delivered event in IST.

The live all-time sum was **₹2,480.50** from nine delivered orders. Eight COD orders contributed ₹1,813.50 and one Razorpay order contributed ₹667. All nine observed payments were captured. No delivered order lacked a delivery event. **₹2,155.50** within 90 IST days plus **₹325** older sales reconciles exactly. Status determines eligibility, with no payment join that could multiply sales. Pending, failed or cancelled orders outside delivered status are excluded. Refunds remain separate under the existing definition. The local database test passed with 1,101 deliveries and repeated events. Unauthorized aggregate access was denied. Browser tests proved a store failure retained sales, and sales failure showed retry instead of zero. Reconcile again after staging transactions.

### 15 · Admin notifications — Fixed – Requires Live Testing

The bell depended on a possibly missing profile and counted only an opened page. AuthContext now completes first. NotificationBell renders a portal outside the header stacking context, scopes reads and writes to the authenticated ID and loads the exact unread count independently of list pages. It supports older and newer pages, single and bulk reads, focus refresh, polling, Realtime cleanup, Escape, outside dismissal and permission-aware links. The existing keyed layout resets account-specific state. Migration A added notifications to the live publication. The recipient policies and super-admin policy remain in effect.

Browser fixtures passed the 24-unread badge before opening, individual decrement, older page, mark-all, Escape, outside click and panel bounds at ten widths. Live metadata included order_id. Confirm cross-account isolation and live event arrival using controlled accounts. A database event is separate from device push delivery.

## Cross-application evidence

- The live minimum is ₹50. The table in issue 03 reflects both active zones. Client tests covered an interrupted lookup and refreshed totals. The database fixtures covered missing and free rules, quote mismatch rollback and payment capture validation.
- The live catalog has 1,031 store listings with untracked quantity and zero configured seller packs. Local database fixtures exercised separate pack prices, stock limits and cancellation restoration. A seller-to-customer live change remains a staging check.
- All observed store references resolved. The seven service requests referenced service categories. None had an assigned provider or scheduled time. Booking, acceptance and rescheduling across real accounts remain open. Provider tests queried orders for the expected store.
- Delivery assignments resolved to both a partner and an order. All nine delivered orders had a captured payment and a delivery history event. Read-only checks establish those relationships. A new order and handoff need controlled accounts.
- Each notification had a recipient. The customer policies scope reads and updates to auth.uid(). The existing super-admin policy grants broader access. The Admin UI filters the inbox by the signed-in user. Direct users.role updates are denied to the authenticated role.
- Five pending gateway payment records require reconciliation. No payment, refund, settlement, credential or approval state was changed. Seven existing Supabase security advisor categories remain for separate review, including function privileges, search path and leaked password protection. See the [project advisors](https://supabase.com/dashboard/project/tgsatlsjbxdvcgadaqgh/advisors/security).

## Test record

| Check | Observed result |
| --- | --- |
| Node regression suite | 13 passed, zero failed. All five prior cases remain. |
| PostgreSQL fixtures | Both PGlite programs passed, including the three incremental migrations on isolated schemas. Publication setup was conditional. No live subscription was started by the SQL tests. |
| Admin | Vite production build passed. The sole configured lint script returned exit 0 with 65 warnings, including unused imports, hook dependencies and Fast Refresh conventions. |
| Customer, delivery and provider | Each Expo production export produced web JS, Android Hermes bytecode and iOS Hermes bytecode. No signed APK, AAB, IPA, Xcode build or installed-device run was performed. Physical device coverage remains open. |
| Browser | Local Chrome runs with Playwright and isolated fixtures passed. No uncaught page errors or non-resource console errors were recorded in the final checks. External resources were intercepted and expected failed resource messages were excluded. |
| Responsive widths | 320, 360, 375, 390, 412, 430, 768, 1024, 1366 and 1920 CSS pixels. Admin inbox panel, cart and checkout controls, service roots, Tamil Place Order and all delivery tabs were checked. Provider checks covered sign-in layout and ten round trips between the Dashboard and a populated Orders tab. This was not a visual audit of every authenticated page. |
| Hosted assets | Public documents at the three README hosts responded with HTTP 200. Their entry bundles differed from the local candidate. No delivery web URL was identified. No hosted fix is certified here. |

The browser suite uses test-only request interception and a separate browser profile. It exercises real local production bundles without transactions against Supabase. The SQL tests use local fixtures and verify the business assertions, not the full production schema. Playwright Core was added only to tests. See [tests/browser.cjs](tests/browser.cjs) and [tests/qa.test.mjs](tests/qa.test.mjs).

## Deployment and verification

### Configuration

1. In [Supabase URL configuration](https://supabase.com/dashboard/project/tgsatlsjbxdvcgadaqgh/auth/url-configuration), review all applications sharing this project. For the current customer host set Site URL to `https://market-app-customer.vercel.app/`. Add that exact URL and `door2lifecustomer://auth/callback` to Redirect URLs. Also retain the staff setup link `https://market-app-teal.vercel.app/staff-setup` and any verified existing app URLs. If releasing on a custom domain, allow its exact HTTPS root and set the confirmed production domain as canonical. Keep `http://localhost:8081/` for a development project only when that is the actual development origin. Avoid broad production wildcards. Review [Supabase redirect URL guidance](https://supabase.com/docs/guides/auth/redirect-urls).
2. In [Google Cloud clients](https://console.cloud.google.com/auth/clients), select the web OAuth client connected to Supabase. Verify the authorized redirect URI is `https://tgsatlsjbxdvcgadaqgh.supabase.co/auth/v1/callback`. Set the customer HTTPS origin under authorized JavaScript origins where applicable. Check the consent audience, publishing status and test users. In Supabase Authentication → Providers → Google verify the same client is enabled. Keep its secret in the provider settings. See [Google sign-in with Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google) and [PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow).
3. Each app contains a sanitized .env.example. Use hosting variables or an ignored local environment. Supply VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for admin and EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY for each Expo app. Use a public client key and the correct project for that stage. The local customer development URL and hosted customer bundle point at the inspected project. Supply the public variables to production builds separately. A development environment file is not loaded by Expo production export. Set EXPO_PUBLIC_MAP_API_KEY only to a functioning client-facing key with appropriate restrictions. Native scheme door2lifecustomer and package/bundle ID com.door2life.customer must be registered in installed builds. Test Google with a development or standalone build on each OS.
4. Follow [the earlier release security checklist](RELEASE.md) for R2, Razorpay and webhook credential handling. Confirm required server-side secrets privately in the dashboard. An active function alone does not prove that SMTP, push, maps or payments are configured. No credential rotation, test charges, messages or refunds were initiated here.

### SQL release order

The connected ledger has 125 versions through 20261225072335. All 125 match local version identifiers. The 129 local SQL files also include four historical 030a–030d fragments skipped by the CLI. Do not run them separately. The publication contains orders, service_requests, delivery_assignments, delivery_partners, payments, delivery_pool_events and notifications. The live checkout RPC validates quoted_amount, the guarded sales RPC rejects anonymous execution and the pending-payment unique index is present. No migration or Edge Function deployment was needed for this revision.

Live foreign keys matched the service request joins. No assigned service referenced a missing provider and no delivery assignment referenced a missing partner. The inspected policies included customer ownership, assigned providers, scoped telecalling, store owners, assigned delivery partners and super admins. The authenticated role lacked direct UPDATE privilege on users.role. This metadata check does not replace separate-account access tests.

All 12 Edge Functions listed as ACTIVE. They were store-decision-email, send-push-notification, create-staff-account, verify-razorpay-payment, cloudflare-delete, delete-account, kyc-doc-url, razorpay-webhook, reconcile-razorpay-payments, create-razorpay-order, process-refund and cloudflare-upload. No function code deployment is required for this patch.

| Step | File in supabase/supabase/migrations | Effect |
| --- | --- | --- |
| A | 20261225065837_qa_permissions_and_sales.sql | Adds a guarded sales summary, narrows review inserts and conditionally publishes notifications. |
| B | 20261225072010_include_sold_out_packs.sql | Updates the existing list_products signature and preserves its stock-only filter and disabled-listing rule. |
| C | 20261225072335_validate_displayed_quote.sql | Updates the existing place_market_checkout signature with optional expected totals and preserves the historical retry identity. |

Use a staging copy at the same baseline, with a backup and a reviewed schema diff. Run these commands from the project root with a current authenticated Supabase CLI. Replace the project reference with the approved staging target.

```powershell
Set-Location supabase
supabase link --project-ref <staging-ref>
supabase migration list --linked
supabase db push --linked --dry-run
```

Expect an empty plan on this linked production baseline. A staging project still at 20261222145308 should list A, B and C only. Review any other difference before applying it. On the approved target, run `supabase db push --linked`, then `supabase migration list --linked` and verify the policies, RPC grants and publication. Never reset or bootstrap the production project. Keep the previous clients available for rollback. Existing callers that omit quoted_amount remain supported. If a database rollback is needed, use a reviewed forward correction and preserve existing data and access controls.

### Build and release

Keep the sibling shared directory in the Expo build context. For separate Vercel project roots enable inclusion of files outside the root for customer and provider. Retain the repository-level shared directory in any native build upload. Run the following from a fresh project root after configuring environment variables.

```powershell
foreach ($app in 'admin','customer','delivery','provider','tests') { npm ci --prefix $app }
npm run lint --prefix admin
npm run build --prefix admin
npm test --prefix tests
foreach ($app in 'customer','delivery','provider') {
  Push-Location $app
  npx expo export --clear --platform web --platform android --platform ios --max-workers 2 --output-dir dist
  Pop-Location
}
node tests/browser.cjs admin admin/dist
node tests/browser.cjs customer customer/dist
node tests/browser.cjs delivery delivery/dist
node tests/browser.cjs provider provider/dist
```

Browser tests expect installed Chrome or a supported Playwright channel specified by QA_BROWSER. The test project host string is used as a local fixture storage key. If targeting another project, update that key for the isolated tests. The browser suite never needs a real password. For individual web deployments use the existing admin build or the customer/provider build:web scripts with dist as output and SPA rewrites. Delivery web can use `npx expo export -p web`. Publish only after staging validation. Check each hosted HTML asset path and JavaScript hash against the deployed artifact, open direct URLs in a fresh browser, then verify installed native build identifiers. Use the native build pipeline with the correct signing credentials on Android and iOS.

## Cross-application release checklist

The following checks remain open for an authorized staging environment with controlled accounts and devices. They must not be inferred from local fixture results.

- [ ] Sign in and cancel with Google from each approved origin, and test email OTP, one code exchange, new-user setup, existing-user restoration, account conflicts and genuine session expiry.
- [ ] Try Karapadi, Kavilipalayam, Punjai Puliampatti, landmarks, district and PIN variants. Verify GPS denial, low accuracy, map adjustment, edited text and saving both inside and outside a zone.
- [ ] Change staging prices, test exact boundaries, deliberately free delivery and missing rules. Confirm cart and checkout refresh, the minimum excludes fees and displayed prices equal stored totals and gateway paise.
- [ ] Configure two independent seller packs. Test owner zero, unknown store stock, mixed stock, concurrent last-unit orders and cancellation restoration. Reopen customer listings and check seller inventory.
- [ ] Place verified COD and online orders. Confirm admin and only the authorized provider see each order. Test capture, failure, cancellation, retry, recovery and full refund in the gateway sandbox. Verify the webhook signature and idempotence.
- [ ] Submit one booking with repeated taps. Confirm the correct category, saved address and appointment reach Admin. Assign a provider, reject cross-provider access, accept, reschedule and complete. Compare all three displays in IST. Keep service earnings pending.
- [ ] Assign a delivery and verify visibility only to the correct partner. Complete it, verify status in customer and provider apps, and reconcile merchandise sales, commissions, settlement direction, partner earnings including zero, and recorded refunds.
- [ ] Verify inbox events and read status from two sessions. Check one recipient cannot access another account's inbox. Test device push delivery, foreground and background GPS, and reconnect after network loss.
- [ ] Review a delivered purchase, attempt a duplicate, try a different account and page through more than 20 reviews. Test record navigation from notifications with both admin roles.
- [ ] Smoke-test staff invitations, store decisions, approval flows, protected documents and account closure using staging records. Confirm credentials have been rotated.
- [ ] Test all widths on devices with larger text, safe areas and keyboards. Review Tamil strings with a fluent reader. Check long names, dynamic errors, direct links, Android back, iOS gestures and scroll restoration.

## File index

The December 25 implementation touched the following 105 files relative to [3138bbf](https://github.com/VINOTHKUMARM1127/Market-App/commit/3138bbf7970028ceafae939f86314d639bf9cac8). See the follow-up file index at the end for later changes.

### admin

- [admin/.env.example](admin/.env.example)
- [admin/src/components/shared/NotificationBell.jsx](admin/src/components/shared/NotificationBell.jsx)
- [admin/src/contexts/AuthContext.jsx](admin/src/contexts/AuthContext.jsx)
- [admin/src/lib/pricing.js](admin/src/lib/pricing.js)
- [admin/src/pages/dashboard/Dashboard.jsx](admin/src/pages/dashboard/Dashboard.jsx)
- [admin/src/pages/finance/CommissionList.jsx](admin/src/pages/finance/CommissionList.jsx)
- [admin/src/pages/finance/Payments.jsx](admin/src/pages/finance/Payments.jsx)
- [admin/src/pages/finance/Settlements.jsx](admin/src/pages/finance/Settlements.jsx)
- [admin/src/pages/geography/PricingRules.jsx](admin/src/pages/geography/PricingRules.jsx)
- [admin/src/pages/orders/ServiceRequests.jsx](admin/src/pages/orders/ServiceRequests.jsx)

### customer

- [customer/metro.config.js](customer/metro.config.js)
- [customer/src/components/ActiveStoreBanner.js](customer/src/components/ActiveStoreBanner.js)
- [customer/src/components/AuthLayout.js](customer/src/components/AuthLayout.js)
- [customer/src/components/DesktopFooter.js](customer/src/components/DesktopFooter.js)
- [customer/src/components/DesktopHeader.js](customer/src/components/DesktopHeader.js)
- [customer/src/components/DynamicForm.js](customer/src/components/DynamicForm.js)
- [customer/src/components/FloatingTabBar.js](customer/src/components/FloatingTabBar.js)
- [customer/src/components/HomeBanner.js](customer/src/components/HomeBanner.js)
- [customer/src/components/LocationSelector.js](customer/src/components/LocationSelector.js)
- [customer/src/components/LoginPromptModal.js](customer/src/components/LoginPromptModal.js)
- [customer/src/components/OrderSummarySkeleton.js](customer/src/components/OrderSummarySkeleton.js)
- [customer/src/components/ProductCard.js](customer/src/components/ProductCard.js)
- [customer/src/components/ProductsServicesToggle.js](customer/src/components/ProductsServicesToggle.js)
- [customer/src/components/RequireLogin.js](customer/src/components/RequireLogin.js)
- [customer/src/components/ServiceBack.js](customer/src/components/ServiceBack.js)
- [customer/src/components/ServiceTile.js](customer/src/components/ServiceTile.js)
- [customer/src/components/SortFilterBar.js](customer/src/components/SortFilterBar.js)
- [customer/src/components/StatusTimeline.js](customer/src/components/StatusTimeline.js)
- [customer/src/components/StoreCard.js](customer/src/components/StoreCard.js)
- [customer/src/hooks/useDeliveryZone.js](customer/src/hooks/useDeliveryZone.js)
- [customer/src/hooks/useServices.js](customer/src/hooks/useServices.js)
- [customer/src/lib/addressSearch.js](customer/src/lib/addressSearch.js)
- [customer/src/lib/alert.js](customer/src/lib/alert.js)
- [customer/src/lib/alert.web.js](customer/src/lib/alert.web.js)
- [customer/src/lib/availability.js](customer/src/lib/availability.js)
- [customer/src/lib/cartValidation.js](customer/src/lib/cartValidation.js)
- [customer/src/lib/language.js](customer/src/lib/language.js)
- [customer/src/lib/oauth.js](customer/src/lib/oauth.js)
- [customer/src/lib/productHelpers.js](customer/src/lib/productHelpers.js)
- [customer/src/lib/quote.js](customer/src/lib/quote.js)
- [customer/src/lib/services.js](customer/src/lib/services.js)
- [customer/src/lib/supabase.js](customer/src/lib/supabase.js)
- [customer/src/lib/tamil.js](customer/src/lib/tamil.js)
- [customer/src/navigation/AppNavigator.js](customer/src/navigation/AppNavigator.js)
- [customer/src/navigation/CartStack.js](customer/src/navigation/CartStack.js)
- [customer/src/navigation/CategoriesStack.js](customer/src/navigation/CategoriesStack.js)
- [customer/src/navigation/HomeStack.js](customer/src/navigation/HomeStack.js)
- [customer/src/navigation/MainTabs.js](customer/src/navigation/MainTabs.js)
- [customer/src/navigation/OrdersStack.js](customer/src/navigation/OrdersStack.js)
- [customer/src/navigation/ProfileStack.js](customer/src/navigation/ProfileStack.js)
- [customer/src/screens/auth/LocationPermissionScreen.js](customer/src/screens/auth/LocationPermissionScreen.js)
- [customer/src/screens/auth/LoginScreen.js](customer/src/screens/auth/LoginScreen.js)
- [customer/src/screens/auth/NotFoundScreen.js](customer/src/screens/auth/NotFoundScreen.js)
- [customer/src/screens/auth/OtpScreen.js](customer/src/screens/auth/OtpScreen.js)
- [customer/src/screens/auth/ProfileSetupScreen.js](customer/src/screens/auth/ProfileSetupScreen.js)
- [customer/src/screens/auth/SplashScreen.js](customer/src/screens/auth/SplashScreen.js)
- [customer/src/screens/cart/CartScreen.js](customer/src/screens/cart/CartScreen.js)
- [customer/src/screens/cart/CheckoutScreen.js](customer/src/screens/cart/CheckoutScreen.js)
- [customer/src/screens/cart/OrderConfirmationScreen.js](customer/src/screens/cart/OrderConfirmationScreen.js)
- [customer/src/screens/cart/PaymentPendingScreen.js](customer/src/screens/cart/PaymentPendingScreen.js)
- [customer/src/screens/cart/PaymentScreen.js](customer/src/screens/cart/PaymentScreen.js)
- [customer/src/screens/categories/AllCategoriesScreen.js](customer/src/screens/categories/AllCategoriesScreen.js)
- [customer/src/screens/home/CategoryScreen.js](customer/src/screens/home/CategoryScreen.js)
- [customer/src/screens/home/HomeScreen.js](customer/src/screens/home/HomeScreen.js)
- [customer/src/screens/home/ProductDetailScreen.js](customer/src/screens/home/ProductDetailScreen.js)
- [customer/src/screens/home/ProductListScreen.js](customer/src/screens/home/ProductListScreen.js)
- [customer/src/screens/home/SearchScreen.js](customer/src/screens/home/SearchScreen.js)
- [customer/src/screens/home/StoreDetailScreen.js](customer/src/screens/home/StoreDetailScreen.js)
- [customer/src/screens/home/StoreListScreen.js](customer/src/screens/home/StoreListScreen.js)
- [customer/src/screens/home/WishlistScreen.js](customer/src/screens/home/WishlistScreen.js)
- [customer/src/screens/orders/NotificationsScreen.js](customer/src/screens/orders/NotificationsScreen.js)
- [customer/src/screens/orders/OrderDetailScreen.js](customer/src/screens/orders/OrderDetailScreen.js)
- [customer/src/screens/orders/OrderTrackingScreen.js](customer/src/screens/orders/OrderTrackingScreen.js)
- [customer/src/screens/orders/OrdersScreen.js](customer/src/screens/orders/OrdersScreen.js)
- [customer/src/screens/profile/AddAddressScreen.js](customer/src/screens/profile/AddAddressScreen.js)
- [customer/src/screens/profile/AddressesScreen.js](customer/src/screens/profile/AddressesScreen.js)
- [customer/src/screens/profile/LanguageScreen.js](customer/src/screens/profile/LanguageScreen.js)
- [customer/src/screens/profile/MyReviewsScreen.js](customer/src/screens/profile/MyReviewsScreen.js)
- [customer/src/screens/profile/PolicyScreen.js](customer/src/screens/profile/PolicyScreen.js)
- [customer/src/screens/profile/PrivacySecurityScreen.js](customer/src/screens/profile/PrivacySecurityScreen.js)
- [customer/src/screens/profile/ProfileScreen.js](customer/src/screens/profile/ProfileScreen.js)
- [customer/src/screens/profile/ReviewScreen.js](customer/src/screens/profile/ReviewScreen.js)
- [customer/src/screens/profile/SupportScreen.js](customer/src/screens/profile/SupportScreen.js)
- [customer/src/screens/services/ServiceCategoryScreen.js](customer/src/screens/services/ServiceCategoryScreen.js)
- [customer/src/screens/services/ServiceConfirmationScreen.js](customer/src/screens/services/ServiceConfirmationScreen.js)
- [customer/src/screens/services/ServiceRequestScreen.js](customer/src/screens/services/ServiceRequestScreen.js)
- [customer/src/screens/services/ServiceSubcategoryScreen.js](customer/src/screens/services/ServiceSubcategoryScreen.js)
- [customer/src/store/slices/cartSlice.js](customer/src/store/slices/cartSlice.js)

### delivery

- [delivery/src/components/AnimatedTabIcon.js](delivery/src/components/AnimatedTabIcon.js)
- [delivery/src/navigation/DeliveryTabs.js](delivery/src/navigation/DeliveryTabs.js)
- [delivery/src/screens/delivery/DeliveryDashboardScreen.js](delivery/src/screens/delivery/DeliveryDashboardScreen.js)

### provider

- [provider/metro.config.js](provider/metro.config.js)
- [provider/src/components/AppointmentPicker.js](provider/src/components/AppointmentPicker.js)
- [provider/src/screens/seller/ServiceProviderDashboardScreen.js](provider/src/screens/seller/ServiceProviderDashboardScreen.js)

### shared

- [shared/AppointmentPicker.js](shared/AppointmentPicker.js)
- [shared/appointment.js](shared/appointment.js)

### supabase

- [supabase/supabase/migrations/20261225065837_qa_permissions_and_sales.sql](supabase/supabase/migrations/20261225065837_qa_permissions_and_sales.sql)
- [supabase/supabase/migrations/20261225072010_include_sold_out_packs.sql](supabase/supabase/migrations/20261225072010_include_sold_out_packs.sql)
- [supabase/supabase/migrations/20261225072335_validate_displayed_quote.sql](supabase/supabase/migrations/20261225072335_validate_displayed_quote.sql)

### tests

- [tests/backend.cjs](tests/backend.cjs)
- [tests/browser.cjs](tests/browser.cjs)
- [tests/package-lock.json](tests/package-lock.json)
- [tests/package.json](tests/package.json)
- [tests/qa.test.mjs](tests/qa.test.mjs)
- [tests/variants.cjs](tests/variants.cjs)

## Follow-up file index

Compared with [bc54dc0](https://github.com/VINOTHKUMARM1127/Market-App/commit/bc54dc02de03ca857352c86e242c5bf36dc1fd73), 36 files differ, including this report. The Dashboard and useLiveList fixes are already in the checked GitHub baseline. The other changes are local. The package restores the repository copies of the three missing environment examples and four referenced documentation files.

- [QA-REPORT.md](QA-REPORT.md)
- [admin/src/components/LiveDeliveryMap.jsx](admin/src/components/LiveDeliveryMap.jsx)
- [admin/src/components/shared/NotificationBell.jsx](admin/src/components/shared/NotificationBell.jsx)
- [admin/src/components/stores/DeliveryNetworkCard.jsx](admin/src/components/stores/DeliveryNetworkCard.jsx)
- [admin/src/lib/supabase.js](admin/src/lib/supabase.js)
- [admin/src/pages/dashboard/Dashboard.jsx](admin/src/pages/dashboard/Dashboard.jsx)
- [admin/src/pages/orders/OrderDetail.jsx](admin/src/pages/orders/OrderDetail.jsx)
- [admin/src/pages/orders/OrderList.jsx](admin/src/pages/orders/OrderList.jsx)
- [admin/src/pages/orders/ServiceRequests.jsx](admin/src/pages/orders/ServiceRequests.jsx)
- [customer/src/components/Map/index.js](customer/src/components/Map/index.js)
- [customer/src/components/Map/index.web.js](customer/src/components/Map/index.web.js)
- [customer/src/hooks/useDeliveryZone.js](customer/src/hooks/useDeliveryZone.js)
- [customer/src/lib/cartValidation.js](customer/src/lib/cartValidation.js)
- [customer/src/lib/language.js](customer/src/lib/language.js)
- [customer/src/lib/services.js](customer/src/lib/services.js)
- [customer/src/lib/tamil.js](customer/src/lib/tamil.js)
- [customer/src/screens/auth/LoginScreen.js](customer/src/screens/auth/LoginScreen.js)
- [customer/src/screens/cart/CartScreen.js](customer/src/screens/cart/CartScreen.js)
- [customer/src/screens/cart/CheckoutScreen.js](customer/src/screens/cart/CheckoutScreen.js)
- [customer/src/screens/cart/PaymentPendingScreen.js](customer/src/screens/cart/PaymentPendingScreen.js)
- [customer/src/screens/orders/OrderDetailScreen.js](customer/src/screens/orders/OrderDetailScreen.js)
- [customer/src/screens/orders/OrderTrackingScreen.js](customer/src/screens/orders/OrderTrackingScreen.js)
- [customer/src/screens/orders/OrdersScreen.js](customer/src/screens/orders/OrdersScreen.js)
- [customer/src/screens/profile/LanguageScreen.js](customer/src/screens/profile/LanguageScreen.js)
- [customer/src/screens/services/ServiceRequestScreen.js](customer/src/screens/services/ServiceRequestScreen.js)
- [customer/src/screens/services/ServiceSubcategoryScreen.js](customer/src/screens/services/ServiceSubcategoryScreen.js)
- [delivery/src/navigation/DeliveryTabs.js](delivery/src/navigation/DeliveryTabs.js)
- [delivery/src/screens/delivery/AvailableOrdersScreen.js](delivery/src/screens/delivery/AvailableOrdersScreen.js)
- [provider/src/lib/alert.web.js](provider/src/lib/alert.web.js)
- [provider/src/lib/useLiveList.js](provider/src/lib/useLiveList.js)
- [provider/src/screens/auth/LoginScreen.js](provider/src/screens/auth/LoginScreen.js)
- [provider/src/screens/seller/OrderDetailScreen.js](provider/src/screens/seller/OrderDetailScreen.js)
- [provider/src/screens/seller/RequestProductScreen.js](provider/src/screens/seller/RequestProductScreen.js)
- [provider/src/screens/seller/ServiceProviderDashboardScreen.js](provider/src/screens/seller/ServiceProviderDashboardScreen.js)
- [tests/browser.cjs](tests/browser.cjs)
- [tests/qa.test.mjs](tests/qa.test.mjs)
