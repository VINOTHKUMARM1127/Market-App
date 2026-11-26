# Market-App Edge Functions

These Deno handlers live under the Supabase CLI project's function directory. Supabase JS is used for caller lookup and database access. Server-only environment variables authorize upstream requests.

[Backend overview](../../README.md) · [Data dictionary](../../docs/README.md) · [Project overview](../../../README.md)

## Contents

- [Function inventory](#function-inventory)
- [Payment lifecycle](#payment-lifecycle)
- [Media and KYC](#media-and-kyc)
- [Environment variables](#environment-variables)
- [Deploy and verify](#deploy-and-verify)

## Function inventory

The default function URL is `https://YOUR_PROJECT_REF.supabase.co/functions/v1/FUNCTION_NAME`. The table describes tracked code. **Active** means the hosted inventory listed a function with that name on 26 November 2026. It does not establish matching deployed source.

| Function | Input or caller | Authorization and behavior | Hosted inventory |
| --- | --- | --- | --- |
| [create-razorpay-order](create-razorpay-order/index.ts) | Customer POST with `order_id` | Verifies bearer user and order ownership, calculates the amount from the saved order, uses a gateway lease and returns checkout data | Active |
| [verify-razorpay-payment](verify-razorpay-payment/index.ts) | Customer POST with app order and Razorpay order, payment and signature fields | Validates caller and ownership, verifies signature and provider payment state, and calls the capture RPC | Active |
| [razorpay-webhook](razorpay-webhook/index.ts) | Razorpay POST with its signature header | Verifies an HMAC over the original request body. Capture/failure events use payment RPCs. Tracked code recognizes exact capture replays. | Active |
| [process-refund](process-refund/index.ts) | Admin POST with `order_id` and optional `reason` | Checks the caller's administrator role before requesting a Razorpay refund and recording state | Active |
| [reconcile-razorpay-payments](reconcile-razorpay-payments/index.ts) | Scheduled maintenance handler | Reads stale pending payments and compares gateway state. The handler lacks a separate caller check. Require authenticated scheduler ingress and review before deployment. | Absent |
| [cloudflare-upload](cloudflare-upload/index.ts) | Authenticated POST with file information, folder and optional existing key | Returns a presigned R2 PUT and object key. Public URL is omitted for KYC uploads. | Active |
| [cloudflare-delete](cloudflare-delete/index.ts) | Authenticated POST with `urls` | Checks caller and object deletion eligibility before removing allowed R2 objects | Active |
| [kyc-doc-url](kyc-doc-url/index.ts) | Admin POST with `key` | Checks the `super_admin` role and returns a signed private read URL for KYC | Absent |
| [create-staff-account](create-staff-account/index.ts) | Admin POST with account and role information | Checks `super_admin`, supports staff role creation and telecalling access assignments | Active |
| [delete-account](delete-account/index.ts) | Authenticated Customer POST | Uses the caller's own session, calls the anonymization RPC, then bans the Auth user and attempts session revocation | Absent |
| [send-push-notification](send-push-notification/index.ts) | Notifications webhooks containing `record` | Resolves the recipient's push tokens and calls Expo. The handler lacks a separate caller check. Secure and test ingress before enabling. | Absent |

[config.toml](../config.toml) disables the gateway JWT check for create-order, verify-payment, delete-account and webhook. The first three validate the caller inside the handler. The webhook verifies Razorpay's signature. Maintain and test these checks when deploying. Other functions need target-specific gateway settings. Do not globally disable authentication to resolve a delivery or scheduling problem.

## Payment lifecycle

```mermaid
sequenceDiagram
    actor Shopper
    participant DB as PostgreSQL
    participant Edge as Edge Functions
    participant Razorpay
    Shopper->>DB: Place checkout with request ID
    DB-->>Shopper: Persisted order and server amount
    Shopper->>Edge: Request Razorpay order
    Edge->>DB: Check ownership and acquire gateway lease
    Edge->>Razorpay: Create gateway order
    Edge-->>Shopper: Checkout details
    Shopper->>Razorpay: Complete hosted or native checkout
    par Client verification
        Shopper->>Edge: Submit verification fields
    and Webhook
        Razorpay->>Edge: Send signed event
    end
    Edge->>DB: Record capture and advance eligible order
```

Use Razorpay Test Mode and disposable orders in staging. Check amounts from the database, duplicate retries, signature checks, payment capture, rejected payments and refunds. Test retries after a capture has already been reflected in the order. The partial unique index for pending Razorpay payments is a tracked migration. Its release depends on a compatible create-order handler.

## Media and KYC

[Admin](../../../admin/src/lib/cloudflare.js), [Provider](../../../provider/src/lib/cloudflare.js) and [Delivery](../../../delivery/src/lib/cloudflare.js) request an upload URL, then PUT the file directly to R2. The Customer app renders catalog image URLs. The upload function keeps KYC responses private by omitting the public URL. R2 credentials stay on the server. Verify the actual bucket policy, CDN access, key ownership checks and private-download path on the target. Do not attach real identity documents when testing.

## Environment variables

| Variable | Required for | Safe example |
| --- | --- | --- |
| `SUPABASE_URL` | Auth or database calls from functions | `https://example.supabase.co` |
| `SUPABASE_ANON_KEY` | Client construction for caller validation | `YOUR_PUBLIC_CLIENT_KEY` |
| `SUPABASE_SERVICE_ROLE_KEY` | Authorized server-only Auth and database tasks | `SET_IN_EDGE_SECRET_STORE` |
| `RAZORPAY_KEY_ID` | Razorpay API access | `YOUR_TEST_KEY_ID` |
| `RAZORPAY_KEY_SECRET` | Razorpay API, callback verification and refunds | `SET_IN_EDGE_SECRET_STORE` |
| `RAZORPAY_WEBHOOK_SECRET` | Webhook HMAC verification | `SET_IN_EDGE_SECRET_STORE` |
| `R2_ACCOUNT_ID` | R2 endpoint | `YOUR_R2_ACCOUNT_ID` |
| `R2_BUCKET_NAME` | Object bucket | `example-test-bucket` |
| `R2_ACCESS_KEY_ID` | R2 request signing | `SET_IN_EDGE_SECRET_STORE` |
| `R2_SECRET_ACCESS_KEY` | R2 request signing | `SET_IN_EDGE_SECRET_STORE` |
| `R2_PUBLIC_URL` | Public asset URL for non-KYC uploads and file handling | `https://media.example.com` |

Set these through the Supabase runtime or secret manager. Public client keys for the apps are listed in the [root environment table](../../../README.md#environment-variables).

## Deploy and verify

1. Confirm the linked target and its ledger from the [backend guide](../../README.md#deployment-and-drift). Keep sanitized fixtures and third-party sandbox credentials in staging.
2. Set the target's secrets and deploy only the functions needed. From the CLI workdir, use `supabase functions deploy FUNCTION_NAME` for an approved function.
3. For payments, release the compatible create-order and webhook handlers before the pending-payment uniqueness migration. Check retry behavior and duplicate rows before changing the index.
4. For account closure, deploy the RPC migration before the handler. Test the active-order block, anonymization and retention without touching production identities.
5. Verify unauthenticated and unauthorized responses, allowed origins, R2 folder rules and provider callbacks. Retain the previous function version and tested rollback instructions.
