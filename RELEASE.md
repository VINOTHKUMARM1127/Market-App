# Door2Life release review · 22 December 2026

The Supabase project was updated. The four client apps were changed locally. No app store or web hosting release was made.

## Before sharing or taking payments

1. Treat the original ZIP as sensitive. Its Razorpay test secret and Cloudflare R2 access secret matched the configured Supabase secrets at inspection. Replace both key pairs at the issuing providers, update Supabase Edge secrets, verify with synthetic records and retire the exposed keys. Do not use an archived key for testing. A fixed administrator password was removed from the local historical setup files. Reset any account still using that password. No credential was tried against a user.
2. Configure [Razorpay webhooks](https://dashboard.razorpay.com/) in the matching test account for [the webhook endpoint](https://tgsatlsjbxdvcgadaqgh.supabase.co/functions/v1/razorpay-webhook) with payment.captured and payment.failed. A new webhook signing secret was configured in Supabase. Its private local copy is outside the release archive. This is separate from rotating the API keys. Failed attempts leave the gateway order reusable.
3. Review the eight historical pending Razorpay orders and five pending payment rows against the gateway before release. The sets can overlap. No old payment or order was cancelled or marked paid. All eight fail current validation. Seven addresses lack a current rate. Two subtotals are below ₹50. Use current provider evidence for any settlement or refund decision.
4. Store decisions use Resend with RESEND_API_KEY and STORE_EMAIL_FROM. Neither was present at deployment. A failed email leaves the saved decision intact. For staff invitations, allow the admin origin followed by /staff-setup in Supabase Auth redirects and verify SMTP and the password recovery template. The new Admin app requests setup links and does not email passwords. No email was sent during verification.
5. Keep provider secrets outside the source tree. Supply each app's client environment from its example, including the public Supabase URL and publishable or anon key. Rebuild and publish clients separately. Enable pack pricing only after customers have received the new client. Legacy clients cannot select store packs.

## Hosted changes

The five pending migrations dated 22 November and four new migrations dated 22 December were applied in version order through 20261222145308. The hosted ledger was checked. The old 030a–030d filenames are skipped by the CLI. No reset or bootstrap was run.

| Area | Result |
| --- | --- |
| Checkout | Server-side ₹50 merchandise minimum, named pending-payment unique index, validated quotes and payment retries. Explicit zero rates remain valid. |
| Pricing | The extra zone retains ₹30 plus 12% from 1 to under 5 km and ₹60 plus 24% from 5 to under 8 km. Under 1 km and from 8 through 22.5 km remain blocked. Punjai puliampatti is unpriced throughout its 0.5 km radius. No rates were added. |
| Payments | Capture checks match gateway order, payment, INR and amount. Payment state RPCs require the backend. Refund recording uses the gateway refund identifier and only a processed response is recorded. Pending provider refunds need follow-up. |
| Recovery | A five-minute job checks up to 100 recent pending payments per run, aged 10 minutes to 24 hours. No automatic cancellation. Monitor the backlog at higher volumes. Scheduled runs and a manual empty check succeeded. No capture was simulated on the live project. |
| Notifications | Inserts enqueue a single-use dispatch ticket. Production still needs a registered device, valid Expo project credentials and delivery testing. Service requests were added to Realtime. |
| Customer accounts and KYC | Account closure anonymizes customer profile fields and bans sign-in. Historical records remain. The signed KYC URL handler checks administrator access. Bucket privacy and session revocation need integration tests. |
| Reporting | Delivery totals come from all completed assignments. Partner earnings of zero stay zero. The delivery milestone trigger records pickup and completion. Historical dates use status events. Daily delivered merchandise is grouped by the first recorded delivery event in India time. Fees are separate. Seller sales and commission totals use all visible records. |
| Inventory | Each seller can configure existing catalog variants in Inventory. The first pack saved switches that listing to pack sales. Enter the actual count for each pack. Zero stock hides a pack. Unconfigured packs are unavailable. Base stock stays separate. Cancellation restores the exact reserved pack. All 1,031 existing listings retained price, stock and availability after migration. |
| Service providers | Appointment date and time picker, calendar, status filters, calling and map shortcuts. Accepted and ongoing use the scheduled time to distinguish future and current in-progress jobs. Service earnings are deferred by request. |

The nine functions deployed in this pass were create-razorpay-order, verify-razorpay-payment, razorpay-webhook, process-refund, reconcile-razorpay-payments, delete-account, kyc-doc-url, send-push-notification and store-decision-email. All rejected empty, unauthenticated POST requests with HTTP 401. All twelve project functions were listed as active. The scheduler and notification trigger use the project URL from the Vault entry door2life_project_url and a private, short-lived dispatch table. A new environment needs its own URL and pg_cron, pg_net and Vault.

## Client coverage and verification

- The Admin production build and targeted lint passed. Customer, Provider and Delivery produced web and Android JavaScript bundles. These are compilation checks. No native binaries were installed.
- Run `npm ci --prefix tests` and `npm test --prefix tests` with Node 24. The offline tests use in-memory PostgreSQL fixtures. They cover more than 1,000 rows, page failures, duplicate delivery events, zero earnings, mismatched captures, unpriced and free delivery, minimum orders, single-use jobs, separate pack inventory, seller isolation and cancellation.
- Notifications and delivery history have explicit older-page controls. Some order, request and inventory lists fetch successive pages automatically to preserve filtering and counts. Large histories still use memory proportional to the number of visible records.
- Tamil preference persists on the device and covers navigation and profile controls. Full translation remains open. Policy screens load owner-approved strings from public app_settings keys policy_Privacy, policy_Terms, policy_RefundPolicy and policy_Shipping. Until approved copy is supplied they show factual app guidance and flag the missing full policy.
- Before general release, use test accounts for Google login, email OTP, staff setup, delivery handoff, real push, background location, KYC viewing and account closure. Check payment success, failure, duplicate tap, retry, user cancellation, interrupted checkout, webhook replay and refunds in the appropriate test environment. Review existing project security advisor findings separately.
