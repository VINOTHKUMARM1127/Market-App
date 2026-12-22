# Market-App Supabase backend

One Supabase project serves the four Market-App applications. PostgreSQL stores catalog, customer and operational data. Supabase Auth issues sessions, PostgREST exposes allowed queries and RPCs, Realtime publishes selected changes, and Edge Functions handle payment and file integrations. Cloudflare R2 stores files used by the apps.

[Project overview](../README.md) · [Data dictionary](docs/README.md) · [Edge Functions](supabase/functions/README.md)

## Contents

- [Architecture](#architecture)
- [Data model](#data-model)
- [Identity and access](#identity-and-access)
- [Workflow contracts](#workflow-contracts)
- [Storage and real-time updates](#storage-and-real-time-updates)
- [Local Supabase](#local-supabase)
- [Environment and secrets](#environment-and-secrets)
- [Deployment and drift](#deployment-and-drift)
- [Backup and recovery](#backup-and-recovery)
- [Security and troubleshooting](#security-and-troubleshooting)

## Architecture

```mermaid
flowchart LR
    Apps["Admin, Customer, Delivery and Provider"]
    Auth["Supabase Auth"]
    Rest["PostgREST queries and RPCs"]
    Live["Supabase Realtime"]
    Edge["Supabase Edge Functions"]
    DB["PostgreSQL"]
    R2["Cloudflare R2"]
    Pay["Razorpay"]
    Expo["Expo Push API"]
    Apps --> Auth
    Apps --> Rest
    Apps --> Edge
    Apps --> Live
    Auth --> DB
    Rest --> DB
    DB --> Live
    Edge --> Auth
    Edge --> DB
    Edge --> R2
    Edge --> Pay
    Pay --> Edge
    Edge --> Expo
```

| Path | Responsibility |
| --- | --- |
| [supabase/config.toml](supabase/config.toml) | CLI project configuration and gateway JWT overrides for four functions |
| [supabase/migrations/](supabase/migrations/) | Ordered DDL, policies, RPCs, triggers, seed and maintenance SQL |
| [supabase/functions/](supabase/functions/) | Deno Edge Function entry points and shared HTTP code |
| [docs/](docs/) | Table-by-table schema reference, keys, relationships and replay provenance |
| [schema.sql](schema.sql) | Empty historical placeholder. Read the migrations and inspect the target database for its actual schema. |
| [package.json](package.json) | Node dependency for historical scripts. The CLI and Edge runtime are separate. |

## Data model

| Domain | Tables and derived data |
| --- | --- |
| Identity | `users`, `telecalling_access`, `verification_overrides`, `world_conflict_attempts` |
| Catalog and settings | `section_groups`, `sections`, `categories`, `products`, `product_variants`, `banners`, `form_field_config`, `app_settings`, materialized view `popular_products` |
| Sellers and services | `stores`, `store_products`, `store_working_hours`, `product_requests`, `service_providers`, `service_provider_categories` |
| Checkout and customer | `addresses`, `cart_items`, `wishlists`, `orders`, `order_items`, `order_status_history`, `reviews` |
| Dispatch and pricing | `delivery_partners`, `delivery_assignments`, `store_delivery_partners`, `delivery_partner_kyc_history`, `delivery_pool_events`, `delivery_zones`, `pricing_rules` |
| Payments and finance | `payments`, `commission_agreements`, `commission_history`, `commissions`, `settlements`, `delivery_partner_ledgers`, `cod_collections` |
| Requests and communications | `service_requests`, `workforce_requests`, `call_logs`, `notifications`, `push_tokens` |
| Restricted data | `market_private` contains checkout idempotency records, delivery codes, reservations, leases and maintenance data. `catalog_backup` is used for historical catalog snapshots. |

See the [data dictionary](docs/README.md) for column types, primary and foreign keys, and schema differences.

```mermaid
erDiagram
    USERS ||--o{ ADDRESSES : saves
    USERS ||--o{ ORDERS : places
    USERS o|--o{ STORES : owns
    USERS ||--o{ DELIVERY_PARTNERS : registers
    USERS ||--o{ SERVICE_PROVIDERS : registers
    SECTION_GROUPS o|--o{ SECTIONS : groups
    SECTIONS ||--o{ CATEGORIES : contains
    CATEGORIES o|--o{ CATEGORIES : nests
    CATEGORIES o|--o{ PRODUCTS : groups
    PRODUCTS ||--o{ PRODUCT_VARIANTS : has
    PRODUCTS ||--o{ STORE_PRODUCTS : supplies
    STORES ||--o{ STORE_PRODUCTS : lists
    ORDERS ||--o{ ORDER_ITEMS : contains
    ORDERS ||--o{ PAYMENTS : records
    ORDERS ||--o{ DELIVERY_ASSIGNMENTS : dispatches
    DELIVERY_PARTNERS ||--o{ DELIVERY_ASSIGNMENTS : handles
    USERS ||--o{ SERVICE_REQUESTS : creates
    SERVICE_PROVIDERS o|--o{ SERVICE_REQUESTS : handles
    DELIVERY_ZONES ||--o{ PRICING_RULES : defines
```

Cardinality reflects the direction of selected foreign keys. Read the dictionary for nullable and unique constraints and the complete relationship list.

## Identity and access

`public.users.id` relates to `auth.users.id`. The signup trigger creates customer profiles when email is confirmed. Authorized staff provisioning uses the separate trusted app-metadata trigger. Auth JWT database roles such as `authenticated` differ from the application role stored in `public.users.role`.

| Application role | Intended access |
| --- | --- |
| `super_admin` | Admin console, application configuration, approval and operational actions subject to RPC and Edge checks |
| `telecalling` | Staff request queues and call logs, subject to category assignments in `telecalling_access` and RLS |
| `customer` | Own profile, addresses, cart, orders, service requests and related notifications, plus eligible catalog reads |
| `store_owner` | Seller access depends on the matching store and its approval. Service-provider access also depends on its separate approved registration record and can begin from a customer profile. |
| `delivery_partner` | Courier onboarding, eligible dispatch data and assigned work |

App screens use session, role and approval guards. The database separately enforces row visibility and policies. The hosted check found RLS enabled on all application tables in `public`. Public read policies on catalog and configuration do not grant write access. Sensitive profile fields are protected by column privileges and server operations. The tracked customer grants permit authenticated clients to update `name` and `phone`, with row visibility still governed by RLS.

RLS, column grants and `SECURITY DEFINER` execution grants must be reviewed together. A hidden menu or a CORS header does not replace server authorization.

## Workflow contracts

| Workflow | Source-level contract |
| --- | --- |
| Onboarding | `check_email_conflict`, role guards and `register_as_store`, `register_as_service_provider`, `register_as_delivery_partner` help separate accounts and create approval records. |
| Catalog | `get_catalog_tree` returns the hierarchy. `list_products` supports scoped pagination, sort and search. `popular_products` and `get_recommendations` support discovery and personalization. |
| Checkout | `place_market_checkout` verifies the caller and order contents, uses server prices, applies eligibility and zone rules, prevents duplicate checkout requests, and coordinates stock reservations. |
| Order status | Admin and seller status RPCs restrict transitions and gate online orders on capture. COD checkout and online capture can advance eligible orders from pending. Order history and side effects are handled in PostgreSQL. |
| Payment | Edge functions create and verify gateway orders. `claim_gateway_order` and `finish_gateway_order` coordinate a pending Razorpay order. The capture RPC persists payment and order changes. |
| Dispatch | `assign_delivery_partner`, `release_delivery_assignment`, `nearby_available_orders` and `accept_delivery_order` manage dispatch. Eligibility depends on readiness, payment, delivery mode, network and location. |
| Handoff and earnings | `get_delivery_code` and `confirm_delivery` mediate code-based handoff. Completion updates the delivery and order, with ledger and COD handling provided by the applicable migration. |
| Service requests | Customers create `service_requests`. Staff review and assign them. Approved providers use `update_service_job` and `change_service_appointment` for eligible transitions. |
| Customer account closure | The tracked closure function blocks accounts with active orders or incompatible roles, then anonymizes the profile and retains order/payment records. The target needs both the migration and the Edge Function. |

Triggers and function bodies are defined in version order. [001 identity](supabase/migrations/001_identity_access.sql), [010 RLS](supabase/migrations/010_rls_policies.sql), [011 triggers](supabase/migrations/011_triggers_functions.sql), [078 dispatch network](supabase/migrations/078_delivery_mode_and_own_partner_network.sql) and the [marketplace preparation migration](supabase/migrations/20261121155205_prepare_marketplace_release.sql) are useful entry points. Core indexes support foreign-key lookups, order and dispatch filters, cart key uniqueness, variant and category lookup, and text search. The tracked pending-payment index adds a partial unique constraint for pending Razorpay payments. See the [release notes below](#deployment-and-drift) before relying on pending migrations in production.

## Storage and real-time updates

Cloudflare R2 is the storage backend used by the app upload code. The hosted Supabase check found no configured Supabase Storage buckets. The [R2 functions guide](supabase/functions/README.md#media-and-kyc) documents public image URLs and authenticated KYC handling. Keep KYC objects private and test signed downloads.

The hosted `supabase_realtime` publication includes `orders`, `payments`, `delivery_assignments`, `delivery_partners` and `delivery_pool_events`. Customer tracking and order screens refresh for related events. Delivery refreshes assignments and driver state. Admin uses live delivery subscriptions. Customer code also subscribes to `service_requests`, which was absent from the hosted publication at review time. Reopening or refreshing Orders runs a normal query. Confirm publication membership and RLS on any target.

Migrations include jobs for stale driver cleanup, pending-payment cleanup or reconciliation and popularity refresh. They depend on extensions and target configuration, including `pg_cron` and in some cases `pg_net`. Check the job schedule on the target before relying on automation. The push function is written for a notifications webhook, which must also be configured and secured separately.

## Local Supabase

The CLI working directory is this `supabase/` folder, because it contains the nested [supabase/config.toml](supabase/config.toml). Install Docker and the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started). The documentation audit checked CLI 3.2.0 command help. Use PostgreSQL 15 or newer for the cart constraint, and prefer matching the hosted PostgreSQL 17 major version.

**For frontend development**, the shortest supported path is an existing, authorized test project with the required migrations and functions. Provision test accounts there. Use its URL and public key in each app's `.env.local` and configure Auth mail for your test addresses. See [app setup](../README.md#installation-and-local-development).

> [!WARNING]
> The raw historical migration directory is not a portable, unmodified clean bootstrap. [013](supabase/migrations/013_create_admin.sql) is now an inert historical seed. [096](supabase/migrations/096_catalog_groups_and_rpcs.sql) expects catalog IDs from a pre-existing dataset. There are historically ordered function definitions and letter-suffixed files whose CLI handling must be checked. Review and prepare an isolated migration baseline before starting a new stack. Never run a reset against a shared or live project.

**For a local backend**, use these CLI commands from an isolated, unlinked workdir containing a reviewed `supabase/config.toml` and a disposable migration baseline.

```bash
supabase start
supabase status
# Reset only the unlinked local database, using the reviewed migrations.
supabase db reset --no-seed
supabase functions serve --env-file /secure/local/market-edge.env
```

Use the API URL and public key reported by `supabase status`. A physical device needs a reachable development host instead of its own loopback address. Put test fixtures in the disposable database and provision staff through trusted Auth administration. [012](supabase/migrations/012_seed_data.sql), [077](supabase/migrations/077_seed_warehouse_settings_fallback.sql) and [106](supabase/migrations/106_seed_demo_products.sql) contain migration-time seed data. There is no separate tracked `seed.sql`. The `--no-seed` option skips separate CLI seeds and still executes SQL migrations.

The schema reference was checked with an isolated PostgreSQL-compatible replay that supplied historical catalog IDs, stubbed managed Auth and cron behavior, adjusted a historical signature collision and skipped the privileged seed. It does not establish that `supabase start` or a clean Docker reset succeeds with the checkout as-is.

## Environment and secrets

Client apps may hold a public Supabase anon or publishable key. Keep infrastructure keys and provider secrets in the Edge environment. See the complete [variable table](supabase/functions/README.md#environment-variables).

For an authorized target, use the dashboard's function secret settings or the CLI with a local file outside Git.

```bash
supabase secrets set --env-file /secure/local/market-edge.env
```

The supplied `SUPABASE_*` runtime variables depend on the environment. Check local and hosted function configuration separately. Never put a service-role key into an Expo or Vite public variable.

## Deployment and drift

Work from `supabase/`. Review the target with an authorized Supabase account, reconcile its migration ledger, and test a backup restore before scheduling changes. Use one release at a time and select the target explicitly.

```bash
supabase login
supabase link --project-ref YOUR_TEST_PROJECT_REF
supabase migration list
supabase db push --dry-run
# Run only after the dry run, pre-checks and staging tests are approved.
supabase db push
```

Deploy selected functions only after checking their dependencies and authorization settings. Use `supabase functions deploy FUNCTION_NAME` with the intended linked project. See the [function release guide](supabase/functions/README.md#deploy-and-verify) for safe ordering. A Vercel web deploy neither applies SQL migrations nor publishes Edge Functions.

See the [22 December 2026 deployment record](../RELEASE.md) for the current release. The following snapshot is historical.

### Hosted snapshot on 26 November 2026

| Item | Observed state |
| --- | --- |
| PostgreSQL | 17.6 |
| Ledger | Versions `001`–`109`, both 21 November preparation migrations, and the 22 November user-column and cart-key changes |
| Tracked SQL still absent from the ledger | `20261122052233` (RPC baseline), `20261122052234` (payment index), `20261122052450` (account closure), `20261122055709` (minimum subtotal), `20261122121307` (missing delivery pricing) |
| Active Edge Functions | Seven functions, listed in the [function inventory](supabase/functions/README.md) |
| Outstanding integration checks | Real Google sign-in, hosted OTP delivery, Razorpay Test Mode end-to-end, owner-approved pricing and policy text |

Treat ledger absence separately from object absence. For example, the baseline migration records several RPCs that already exist live. Verify exact definitions before reconciling history. Pending pricing changes deliberately distinguish missing slabs from explicit zero prices. They do not choose new rates.

## Backup and recovery

- Use the target's supported database backup or export tools and record the migration ledger, role grants and deployed function versions separately.
- Back up and restore R2 objects under their own controls. PostgreSQL stores object references and does not contain the image or KYC files.
- Record Auth redirects, SMTP/template configuration and provider webhook settings without copying secrets into Git. Recover or rotate credentials through the applicable provider.
- Rehearse restore on an isolated target. Verify RLS, orders, payments, delivery history and objects before cutover. Reinstate only approved functions and schedules.

## Security and troubleshooting

- If a schema change fails, inspect the exact migration version and dependency. A history repair does not install missing objects. Test the repair against an isolated copy first.
- If a query returns empty data for a signed-in account, verify table grants, RLS, Auth user/profile ownership, role and approvals before changing permissions.
- For signup failures, verify Auth templates and redirects, client URL and public key, and delivery limits. A successful HTTP status does not prove inbox delivery.
- For R2 and payments, check server environment, function versions and upstream responses in staging. Verify live/test mode alignment for payment webhooks.
- A hosted legacy delivery-code field remains populated and has browser-role read privileges subject to RLS. Plan to retire that access after checking deployed client and RPC compatibility. See the [schema comparison](docs/README.md#hosted-schema-differences).
- Before exposing additional function routes, add and test explicit authentication to scheduled reconciliation and push handlers. Upload signing allows a caller-supplied existing object key under the requested folder. Enforce ownership and folder authorization for replacements, and keep KYC objects private.
- [test-058-signup-role.js](test-058-signup-role.js) is a historical signup check and creates a user. [test-users.js](test-users.js) and [test-users.ts](test-users.ts) are historical user-query scripts. They contain environment-specific values and do not form a portable test runner. Prepare isolated credentials and fixtures before using the scripts.
- Historical bootstrap files contain fixed example credentials or environment configuration. Remove hardcoded configuration in a separate code change and review any prior credential exposure with the maintainer.
