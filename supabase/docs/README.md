# Marketplace data dictionary

[Project overview](../../README.md) · [Backend guide](../README.md) · [Edge Functions](../supabase/functions/README.md)

The inventory describes the tracked migration chain, including release changes awaiting deployment. It was checked by reading Postgres catalogs after an isolated replay of 121 migration files. The rehearsal used Auth and cron stand-ins, aligned historical seed IDs, adjusted the obsolete function signature before its replacement, and excluded the privileged historical seed. It did not read application rows. See [deployment and drift](../README.md#deployment-and-drift) for hosted status.

## Contents

- [Identity and access](#identity-and-access)
- [Catalog and configuration](#catalog-and-configuration)
- [Provider and service records](#provider-and-service-records)
- [Customer and order records](#customer-and-order-records)
- [Delivery and pricing](#delivery-and-pricing)
- [Payments and communications](#payments-and-communications)
- [Private and historical data](#private-and-historical-data)
- [Indexes and derived data](#indexes-and-derived-data)
- [Triggers and access policies](#triggers-and-access-policies)
- [Hosted schema differences](#hosted-schema-differences)

## Reading the inventory

Names are under the `public` schema unless a private schema is specified. † marks columns with a `NOT NULL` constraint in the replay. PK, FK and UQ identify primary, foreign and unique constraints. Standalone indexes and functional rules are described after the table inventory. Review the versioned SQL for defaults, check constraints and policy predicates.


## Identity and access

| Table | Columns | Keys |
| --- | --- | --- |
| `users` | `id uuid` †<br>`name text`<br>`phone text`<br>`email text`<br>`role user_role` †<br>`avatar text`<br>`verification_status verification_status` †<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE` |
| `telecalling_access` | `id uuid` †<br>`user_id uuid` †<br>`category_id uuid` †<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`<br>UQ `UNIQUE (user_id, category_id)` |
| `verification_overrides` | `id uuid` †<br>`user_id uuid` †<br>`previous_status verification_status` †<br>`new_status verification_status` †<br>`reason text` †<br>`overridden_by uuid` †<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (overridden_by) REFERENCES users(id)`<br>FK `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `world_conflict_attempts` | `id uuid` †<br>`user_id uuid` †<br>`attempted_world text` †<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |

## Catalog and configuration

| Table | Columns | Keys |
| --- | --- | --- |
| `section_groups` | `id uuid` †<br>`name text` †<br>`slug text` †<br>`icon text`<br>`image_url text`<br>`sort_order integer` †<br>`is_active boolean` †<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>UQ `UNIQUE (name)`<br>UQ `UNIQUE (slug)` |
| `sections` | `id uuid` †<br>`name text` †<br>`theme_color text` †<br>`icon text`<br>`sort_order integer` †<br>`is_active boolean` †<br>`created_at timestamp with time zone` †<br>`group_id uuid`<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (group_id) REFERENCES section_groups(id) ON DELETE SET NULL`<br>UQ `UNIQUE (name)` |
| `categories` | `id uuid` †<br>`name text` †<br>`section_id uuid` †<br>`parent_id uuid`<br>`sort_order integer` †<br>`is_active boolean` †<br>`created_at timestamp with time zone` †<br>`image_url text`<br>`item_type catalog_item_type` †<br>`slug text` †<br>`description text`<br>`icon text`<br>`level integer`<br>`status text` | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE RESTRICT`<br>FK `FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE CASCADE` |
| `products` | `id uuid` †<br>`name text` †<br>`description text`<br>`images jsonb`<br>`category_id uuid`<br>`section_id uuid` †<br>`unit text`<br>`is_active boolean` †<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` †<br>`mrp numeric(10,2)`<br>`price numeric(10,2)`<br>`min_price numeric(10,2)`<br>`default_price numeric(10,2)`<br>`has_variants boolean` †<br>`slug text` †<br>`brand text`<br>`sku text`<br>`discount_price numeric(10,2)`<br>`stock_quantity integer` †<br>`attributes jsonb` †<br>`is_featured boolean` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT`<br>FK `FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE CASCADE` |
| `product_variants` | `id uuid` †<br>`product_id uuid` †<br>`label text` †<br>`price numeric(10,2)` †<br>`mrp numeric(10,2)`<br>`sku text`<br>`is_default boolean` †<br>`is_active boolean` †<br>`sort_order integer` †<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE` |
| `banners` | `id uuid` †<br>`title text` †<br>`subtitle text`<br>`image_url text` †<br>`section_id uuid`<br>`link_type text`<br>`link_target text`<br>`sort_order integer` †<br>`is_active boolean` †<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE SET NULL` |
| `form_field_config` | `id uuid` †<br>`form_name text` †<br>`field_name text` †<br>`field_label text` †<br>`field_type text` †<br>`is_mandatory boolean` †<br>`is_visible boolean` †<br>`sort_order integer` †<br>`options jsonb`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>UQ `UNIQUE (form_name, field_name)` |
| `app_settings` | `id uuid` †<br>`key text` †<br>`value jsonb` †<br>`description text`<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>UQ `UNIQUE (key)` |

## Provider and service records

| Table | Columns | Keys |
| --- | --- | --- |
| `stores` | `id uuid` †<br>`name text` †<br>`section_id uuid`<br>`owner_id uuid`<br>`owner_name text`<br>`owner_phone text`<br>`owner_email text`<br>`address text`<br>`lat double precision`<br>`lng double precision`<br>`is_client_owned boolean` †<br>`fulfillment_mode fulfillment_mode` †<br>`status store_status` †<br>`rejection_reason text`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` †<br>`is_admin_store boolean` †<br>`delivery_mode delivery_mode` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (owner_id) REFERENCES users(id)`<br>FK `FOREIGN KEY (section_id) REFERENCES sections(id)` |
| `store_products` | `id uuid` †<br>`store_id uuid` †<br>`product_id uuid` †<br>`price numeric(10,2)` †<br>`is_available boolean` †<br>`created_at timestamp with time zone` †<br>`mrp numeric(10,2)`<br>`stock_quantity integer` | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE`<br>UQ `UNIQUE (store_id, product_id)` |
| `store_working_hours` | `id uuid` †<br>`store_id uuid` †<br>`day_of_week smallint` †<br>`open_time time without time zone`<br>`close_time time without time zone`<br>`is_closed boolean` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE`<br>UQ `UNIQUE (store_id, day_of_week)` |
| `product_requests` | `id uuid` †<br>`store_id uuid` †<br>`submitted_by uuid` †<br>`name text` †<br>`description text`<br>`category_id uuid` †<br>`section_id uuid` †<br>`unit text`<br>`proposed_price numeric(10,2)`<br>`images jsonb`<br>`status store_status` †<br>`rejection_reason text`<br>`reviewed_by uuid`<br>`reviewed_at timestamp with time zone`<br>`created_product_id uuid`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (category_id) REFERENCES categories(id)`<br>FK `FOREIGN KEY (created_product_id) REFERENCES products(id)`<br>FK `FOREIGN KEY (reviewed_by) REFERENCES users(id)`<br>FK `FOREIGN KEY (section_id) REFERENCES sections(id)`<br>FK `FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (submitted_by) REFERENCES users(id)` |
| `service_providers` | `id uuid` †<br>`user_id uuid` †<br>`name text` †<br>`phone text` †<br>`status store_status` †<br>`rejection_reason text`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `service_provider_categories` | `id uuid` †<br>`provider_id uuid` †<br>`category_id uuid` †<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (provider_id) REFERENCES service_providers(id) ON DELETE CASCADE`<br>UQ `UNIQUE (provider_id, category_id)` |
| `service_requests` | `id uuid` †<br>`customer_id uuid` †<br>`category_id uuid` †<br>`phone text`<br>`address text`<br>`preferred_time timestamp with time zone`<br>`status service_request_status` †<br>`assigned_agent_id uuid`<br>`notes text`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` †<br>`provider_id uuid`<br>`provider_response text`<br>`scheduled_at timestamp with time zone` | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT`<br>FK `FOREIGN KEY (assigned_agent_id) REFERENCES users(id)`<br>FK `FOREIGN KEY (customer_id) REFERENCES users(id)`<br>FK `FOREIGN KEY (provider_id) REFERENCES service_providers(id)` |
| `workforce_requests` | `id uuid` †<br>`customer_name text`<br>`phone text`<br>`headcount integer`<br>`date_needed date`<br>`location text`<br>`contact_person text`<br>`category_id uuid`<br>`status workforce_request_status` †<br>`assigned_agent_id uuid`<br>`notes text`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (assigned_agent_id) REFERENCES users(id)`<br>FK `FOREIGN KEY (category_id) REFERENCES categories(id)` |

## Customer and order records

| Table | Columns | Keys |
| --- | --- | --- |
| `addresses` | `id uuid` †<br>`user_id uuid` †<br>`label text` †<br>`address_text text` †<br>`lat double precision`<br>`lng double precision`<br>`is_default boolean` †<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `cart_items` | `id uuid` †<br>`customer_id uuid` †<br>`product_id uuid` †<br>`variant_id uuid`<br>`store_id uuid`<br>`store_name text`<br>`section_id uuid`<br>`quantity numeric(10,2)` †<br>`unit_price numeric(10,2)` †<br>`unit text`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (section_id) REFERENCES sections(id)`<br>FK `FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE SET NULL`<br>UQ `UNIQUE NULLS NOT DISTINCT (customer_id, product_id, variant_id, store_id)` |
| `wishlists` | `id uuid` †<br>`customer_id uuid` †<br>`product_id uuid` †<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE`<br>UQ `UNIQUE (customer_id, product_id)` |
| `orders` | `id uuid` †<br>`customer_id uuid` †<br>`section_id uuid` †<br>`store_id uuid` †<br>`order_source order_source` †<br>`status order_status` †<br>`total numeric(12,2)` †<br>`delivery_charge numeric(10,2)` †<br>`platform_fee numeric(10,2)` †<br>`payment_method payment_method`<br>`delivery_address text`<br>`delivery_lat double precision`<br>`delivery_lng double precision`<br>`notes text`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` †<br>`driver_visibility order_driver_visibility` †<br>`delivery_partner_earning numeric(10,2)` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (customer_id) REFERENCES users(id)`<br>FK `FOREIGN KEY (section_id) REFERENCES sections(id)`<br>FK `FOREIGN KEY (store_id) REFERENCES stores(id)` |
| `order_items` | `id uuid` †<br>`order_id uuid` †<br>`product_id uuid`<br>`product_name text` †<br>`quantity numeric(10,2)` †<br>`unit_price numeric(10,2)` †<br>`total_price numeric(12,2)` †<br>`variant_id uuid`<br>`variant_label text`<br>`section_id uuid` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (product_id) REFERENCES products(id)`<br>FK `FOREIGN KEY (section_id) REFERENCES sections(id)`<br>FK `FOREIGN KEY (variant_id) REFERENCES product_variants(id)` |
| `order_status_history` | `id uuid` †<br>`order_id uuid` †<br>`status order_status` †<br>`changed_by uuid`<br>`notes text`<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (changed_by) REFERENCES users(id)`<br>FK `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE` |
| `reviews` | `id uuid` †<br>`order_id uuid` †<br>`customer_id uuid` †<br>`store_id uuid`<br>`rating smallint` †<br>`comment text`<br>`photos jsonb`<br>`created_at timestamp with time zone` †<br>`product_id uuid`<br>`is_hidden boolean` †<br>`hidden_reason text`<br>`hidden_at timestamp with time zone`<br>`hidden_by uuid` | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (hidden_by) REFERENCES users(id)`<br>FK `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL`<br>FK `FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL`<br>UQ `UNIQUE (order_id, product_id, customer_id)` |

## Delivery and pricing

| Table | Columns | Keys |
| --- | --- | --- |
| `delivery_partners` | `id uuid` †<br>`user_id uuid` †<br>`name text` †<br>`phone text` †<br>`current_lat double precision`<br>`current_lng double precision`<br>`aadhar_url text`<br>`license_url text`<br>`kyc_status kyc_status` †<br>`location_sharing_active boolean` †<br>`verified boolean` †<br>`rejection_reason text`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` †<br>`rejection_reason_type delivery_rejection_reason_type`<br>`location_updated_at timestamp with time zone`<br>`search_radius_km numeric` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `delivery_partner_kyc_history` | `id uuid` †<br>`partner_id uuid` †<br>`kyc_status kyc_status` †<br>`rejection_reason_type delivery_rejection_reason_type`<br>`rejection_reason text`<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (partner_id) REFERENCES delivery_partners(id) ON DELETE CASCADE` |
| `delivery_assignments` | `id uuid` †<br>`order_id uuid` †<br>`partner_id uuid` †<br>`pickup_lat double precision`<br>`pickup_lng double precision`<br>`drop_lat double precision`<br>`drop_lng double precision`<br>`otp text`<br>`status delivery_assignment_status` †<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (partner_id) REFERENCES delivery_partners(id)`<br>FK `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE` |
| `delivery_pool_events` | `id bigint` †<br>`order_id uuid` †<br>`store_id uuid`<br>`status text` †<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)` |
| `store_delivery_partners` | `id uuid` †<br>`store_id uuid` †<br>`partner_id uuid` †<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (partner_id) REFERENCES delivery_partners(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE`<br>UQ `UNIQUE (store_id, partner_id)` |
| `delivery_zones` | `id uuid` †<br>`name text` †<br>`center_lat double precision` †<br>`center_lng double precision` †<br>`radius_km numeric(6,2)` †<br>`is_active boolean` †<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)` |
| `pricing_rules` | `id uuid` †<br>`zone_id uuid` †<br>`min_distance_km numeric(6,2)` †<br>`max_distance_km numeric(6,2)` †<br>`delivery_charge numeric(10,2)` †<br>`platform_fee_percent numeric(5,2)` †<br>`is_active boolean` †<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (zone_id) REFERENCES delivery_zones(id) ON DELETE CASCADE` |

## Payments and communications

| Table | Columns | Keys |
| --- | --- | --- |
| `payments` | `id uuid` †<br>`order_id uuid` †<br>`method payment_method` †<br>`gateway_ref text`<br>`status payment_status` †<br>`amount numeric(12,2)` †<br>`created_at timestamp with time zone` †<br>`gateway_order_id text` | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE` |
| `commission_agreements` | `id uuid` †<br>`store_id uuid` †<br>`rate numeric(10,2)` †<br>`structure commission_structure` †<br>`status agreement_status` †<br>`effective_from date` †<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE` |
| `commission_history` | `id uuid` †<br>`agreement_id uuid` †<br>`previous_rate numeric(10,2)`<br>`new_rate numeric(10,2)`<br>`previous_status agreement_status`<br>`new_status agreement_status`<br>`changed_by uuid`<br>`change_reason text`<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (agreement_id) REFERENCES commission_agreements(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (changed_by) REFERENCES users(id)` |
| `commissions` | `id uuid` †<br>`order_id uuid` †<br>`store_id uuid` †<br>`amount numeric(12,2)` †<br>`rate_applied numeric(10,2)` †<br>`structure_applied commission_structure` †<br>`payable_to commission_payable_to` †<br>`status commission_status` †<br>`created_at timestamp with time zone` †<br>`settlement_id uuid` | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (settlement_id) REFERENCES settlements(id)`<br>FK `FOREIGN KEY (store_id) REFERENCES stores(id)` |
| `settlements` | `id uuid` †<br>`store_id uuid` †<br>`period_start date` †<br>`period_end date` †<br>`total_commission_platform numeric(12,2)` †<br>`total_commission_store numeric(12,2)` †<br>`net_amount numeric(12,2)` †<br>`total_orders integer` †<br>`status settlement_status` †<br>`paid_at timestamp with time zone`<br>`paid_by uuid`<br>`notes text`<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (paid_by) REFERENCES users(id)`<br>FK `FOREIGN KEY (store_id) REFERENCES stores(id)` |
| `delivery_partner_ledgers` | `id uuid` †<br>`partner_id uuid` †<br>`order_id uuid`<br>`transaction_type ledger_transaction_type` †<br>`amount numeric(12,2)` †<br>`reference_id text`<br>`description text`<br>`created_at timestamp with time zone` †<br>`created_by uuid` | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (created_by) REFERENCES users(id)`<br>FK `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL`<br>FK `FOREIGN KEY (partner_id) REFERENCES delivery_partners(id) ON DELETE CASCADE` |
| `cod_collections` | `id uuid` †<br>`partner_id uuid` †<br>`order_id uuid` †<br>`amount_collected numeric(12,2)` †<br>`status cod_status` †<br>`remitted_at timestamp with time zone`<br>`netted_ledger_id uuid`<br>`notes text`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (netted_ledger_id) REFERENCES delivery_partner_ledgers(id)`<br>FK `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (partner_id) REFERENCES delivery_partners(id) ON DELETE CASCADE` |
| `call_logs` | `id uuid` †<br>`lead_id uuid` †<br>`lead_type text` †<br>`agent_id uuid` †<br>`outcome call_outcome` †<br>`notes text`<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (agent_id) REFERENCES users(id)` |
| `notifications` | `id uuid` †<br>`user_id uuid` †<br>`title text` †<br>`body text`<br>`type text`<br>`is_read boolean` †<br>`metadata jsonb`<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `push_tokens` | `id uuid` †<br>`user_id uuid` †<br>`token text` †<br>`platform text` †<br>`device_id text`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)`<br>FK `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`<br>UQ `UNIQUE (user_id, token)` |

## Private and historical data

Private checkout and delivery support tables are accessed through backend operations. Catalog snapshots are historical migration data. Keep both schemas outside the client API exposure list.

| Table | Columns | Keys |
| --- | --- | --- |
| `catalog_backup.categories_20261024` | `id uuid`<br>`name text`<br>`section_id uuid`<br>`parent_id uuid`<br>`sort_order integer`<br>`is_active boolean`<br>`created_at timestamp with time zone`<br>`image_url text`<br>`item_type catalog_item_type` | — |
| `catalog_backup.products_cat_map_20261024` | `id uuid`<br>`category_id uuid`<br>`section_id uuid`<br>`name text` | — |
| `catalog_backup.section_groups_20261024` | `id uuid`<br>`name text`<br>`slug text`<br>`icon text`<br>`image_url text`<br>`sort_order integer`<br>`is_active boolean`<br>`created_at timestamp with time zone`<br>`updated_at timestamp with time zone` | — |
| `catalog_backup.sections_20261024` | `id uuid`<br>`name text`<br>`theme_color text`<br>`icon text`<br>`sort_order integer`<br>`is_active boolean`<br>`created_at timestamp with time zone`<br>`group_id uuid`<br>`updated_at timestamp with time zone` | — |
| `market_private.cart_items_dedupe_backup` | `id uuid` †<br>`customer_id uuid` †<br>`product_id uuid` †<br>`variant_id uuid`<br>`store_id uuid`<br>`store_name text`<br>`section_id uuid`<br>`quantity numeric(10,2)` †<br>`unit_price numeric(10,2)` †<br>`unit text`<br>`created_at timestamp with time zone` †<br>`updated_at timestamp with time zone` † | PK `PRIMARY KEY (id)` |
| `market_private.checkouts` | `customer_id uuid` †<br>`request_id text` †<br>`parameters jsonb` †<br>`order_ids uuid[]` †<br>`created_at timestamp with time zone` † | PK `PRIMARY KEY (customer_id, request_id)`<br>FK `FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE` |
| `market_private.closed_customer_accounts` | `customer_id uuid` †<br>`closed_at timestamp with time zone` † | PK `PRIMARY KEY (customer_id)`<br>FK `FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE` |
| `market_private.delivery_codes` | `assignment_id uuid` †<br>`code text` †<br>`failed_attempts integer` †<br>`locked_until timestamp with time zone` | PK `PRIMARY KEY (assignment_id)`<br>FK `FOREIGN KEY (assignment_id) REFERENCES delivery_assignments(id) ON DELETE CASCADE` |
| `market_private.gateway_order_leases` | `order_id uuid` †<br>`token uuid` †<br>`expires_at timestamp with time zone` † | PK `PRIMARY KEY (order_id)`<br>FK `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE` |
| `market_private.inventory_reservations` | `order_item_id uuid` †<br>`order_id uuid` †<br>`product_id uuid` †<br>`store_product_id uuid`<br>`quantity integer` † | PK `PRIMARY KEY (order_item_id)`<br>FK `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE`<br>FK `FOREIGN KEY (product_id) REFERENCES products(id)`<br>FK `FOREIGN KEY (store_product_id) REFERENCES store_products(id) ON DELETE SET NULL` |

## Indexes and derived data

The replay showed 166 PostgreSQL indexes reported in the public schema, including primary, foreign-key lookup, uniqueness and search indexes. Selected indexes underpinning app workflows are listed below.

| Index | Table | Indexed expression or purpose |
| --- | --- | --- |
| `cart_items_customer_id_product_id_variant_id_store_id_key` | `cart_items` | `btree (customer_id, product_id, variant_id, store_id) NULLS NOT DISTINCT` |
| `idx_cart_items_customer` | `cart_items` | `btree (customer_id)` |
| `idx_categories_parent` | `categories` | `btree (parent_id)` |
| `idx_categories_name_trgm` | `categories` | `gin (name gin_trgm_ops)` |
| `idx_products_name_trgm` | `products` | `gin (name gin_trgm_ops)` |
| `idx_stores_name_trgm` | `stores` | `gin (name gin_trgm_ops)` |
| `idx_delivery_assignments_order` | `delivery_assignments` | `btree (order_id)` |
| `idx_delivery_assignments_partner` | `delivery_assignments` | `btree (partner_id)` |
| `idx_delivery_assignments_status` | `delivery_assignments` | `btree (status)` |
| `idx_delivery_partner_ledgers_order` | `delivery_partner_ledgers` | `btree (order_id)` |
| `idx_delivery_partner_ledgers_partner` | `delivery_partner_ledgers` | `btree (partner_id)` |
| `payments_one_pending_razorpay` | `payments` | `btree (order_id) WHERE ((method = 'razorpay'::payment_method) AND (status = 'pending'::payment_status))` |

The pending-payment unique index is tracked in SQL and was absent from the hosted ledger. The cart key includes nullable variant and store identifiers and uses `NULLS NOT DISTINCT`. [Search index migration](../supabase/migrations/095_search_index.sql) enables trigram lookup. [Popularity migration](../supabase/migrations/035_popularity_and_recommendations.sql) creates the `popular_products` materialized view and its refresh function.

## Triggers and access policies

| Table | Trigger | Event | Function |
| --- | --- | --- | --- |
| `auth.users` | `on_auth_user_created` | INSERT, UPDATE | `handle_new_user()` |
| `auth.users` | `zz_provision_marketplace_staff` | INSERT | `market_private.provision_staff_account()` |
| `public.delivery_assignments` | `mark_order_picked_up` | UPDATE | `market_private.mark_order_picked_up()` |
| `public.delivery_assignments` | `on_delivery_assignment_created` | INSERT | `generate_delivery_otp()` |
| `public.delivery_partners` | `on_delivery_partner_kyc_status_change` | UPDATE | `log_delivery_kyc_status_change()` |
| `public.order_items` | `reserve_order_stock` | INSERT | `market_private.reserve_order_stock()` |
| `public.orders` | `on_order_commission` | UPDATE | `handle_order_commission()` |
| `public.orders` | `on_order_created` | INSERT | `handle_order_created()` |
| `public.orders` | `on_order_delivered` | UPDATE | `handle_order_delivered()` |
| `public.orders` | `on_order_delivery_pool_event` | INSERT, UPDATE | `log_delivery_pool_event()` |
| `public.orders` | `on_order_insert_set_source` | INSERT | `set_order_source()` |
| `public.orders` | `on_order_status_change` | UPDATE | `handle_order_status_change()` |
| `public.orders` | `prevent_closed_customer_order` | INSERT | `market_private.prevent_closed_customer_order()` |
| `public.orders` | `release_order_stock` | UPDATE | `market_private.release_order_stock()` |
| `public.users` | `prevent_closed_customer_profile_update` | UPDATE | `market_private.prevent_closed_customer_profile_update()` |

- Public RLS policies cover catalog and settings reads, customer ownership, seller listings and owned orders, driver assignment and pool access, and staff operations. See [010](../supabase/migrations/010_rls_policies.sql), [014](../supabase/migrations/014_customer_app.sql), [078](../supabase/migrations/078_delivery_mode_and_own_partner_network.sql) and the [marketplace preparation migration](../supabase/migrations/20261121155205_prepare_marketplace_release.sql).
- Triggers carry profile creation, order history, inventory reservations and release, delivery state and some financial side effects. Keep them enabled in staging and production. Timestamp triggers maintain `updated_at` on applicable records.
- The role signup trigger ignores user-supplied role metadata. Staff provisioning uses trusted server-set app metadata. The account-closure triggers belong to a later tracked migration.

## Hosted schema differences

A read-only catalog check on 26 November 2026 found the 44 public tables listed here and all of their RLS flags enabled. The hosted schema still has a populated legacy delivery-code column on `orders`, named `delivery_otp`. Both browser roles have column-level read privileges, subject to the table's RLS policies. The replay uses the private delivery-code model from the tracked migrations. Use the code RPC in app code and review compatibility before removing access to the legacy column. The audit checked grants and aggregate counts only.

The hosted schema did not contain `market_private.closed_customer_accounts` when inspected. This table and its guards are present in the tracked closure migration. RLS policy counts, function versions, and migration history can differ between the live environment and a migration replay. The [hosted snapshot](../README.md#hosted-snapshot-on-26-november-2026) lists the release gaps.
