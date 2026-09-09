-- ============================================================
-- 010_rls_policies.sql
-- Row Level Security for all tables
-- ============================================================

-- -------------------------------------------------------
-- Helper function: get current user's role (SECURITY DEFINER)
-- Runs as postgres so it always succeeds, cached per-statement
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.users WHERE id = auth.uid();
$$;

-- Helper: check if user is super_admin
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'super_admin'
  );
$$;

-- Helper: check if user is telecalling
CREATE OR REPLACE FUNCTION public.is_telecalling()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'telecalling'
  );
$$;

-- Helper: get telecalling user's allowed category IDs
CREATE OR REPLACE FUNCTION public.get_telecalling_categories()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT category_id FROM public.telecalling_access WHERE user_id = auth.uid();
$$;

-- -------------------------------------------------------
-- Enable RLS on ALL tables
-- -------------------------------------------------------
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telecalling_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_working_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commission_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commission_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workforce_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_field_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- -------------------------------------------------------
-- SUPER ADMIN: full access to everything
-- -------------------------------------------------------

-- Macro: super admin full CRUD on a table
-- We create individual policies for clarity and auditability.

-- users
CREATE POLICY "super_admin_users_all" ON public.users
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- telecalling_access
CREATE POLICY "super_admin_telecalling_access_all" ON public.telecalling_access
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- sections
CREATE POLICY "super_admin_sections_all" ON public.sections
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- categories
CREATE POLICY "super_admin_categories_all" ON public.categories
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- products
CREATE POLICY "super_admin_products_all" ON public.products
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- service_categories
CREATE POLICY "super_admin_service_categories_all" ON public.service_categories
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- stores
CREATE POLICY "super_admin_stores_all" ON public.stores
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- store_products
CREATE POLICY "super_admin_store_products_all" ON public.store_products
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- store_working_hours
CREATE POLICY "super_admin_store_working_hours_all" ON public.store_working_hours
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- commission_agreements
CREATE POLICY "super_admin_commission_agreements_all" ON public.commission_agreements
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- commission_history
CREATE POLICY "super_admin_commission_history_all" ON public.commission_history
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- delivery_partners
CREATE POLICY "super_admin_delivery_partners_all" ON public.delivery_partners
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- delivery_assignments
CREATE POLICY "super_admin_delivery_assignments_all" ON public.delivery_assignments
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- orders
CREATE POLICY "super_admin_orders_all" ON public.orders
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- order_items
CREATE POLICY "super_admin_order_items_all" ON public.order_items
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- order_status_history
CREATE POLICY "super_admin_order_status_history_all" ON public.order_status_history
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- service_requests
CREATE POLICY "super_admin_service_requests_all" ON public.service_requests
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- workforce_requests
CREATE POLICY "super_admin_workforce_requests_all" ON public.workforce_requests
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- payments
CREATE POLICY "super_admin_payments_all" ON public.payments
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- commissions
CREATE POLICY "super_admin_commissions_all" ON public.commissions
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- settlements
CREATE POLICY "super_admin_settlements_all" ON public.settlements
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- delivery_zones
CREATE POLICY "super_admin_delivery_zones_all" ON public.delivery_zones
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- pricing_rules
CREATE POLICY "super_admin_pricing_rules_all" ON public.pricing_rules
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- form_field_config
CREATE POLICY "super_admin_form_field_config_all" ON public.form_field_config
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- app_settings
CREATE POLICY "super_admin_app_settings_all" ON public.app_settings
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- call_logs
CREATE POLICY "super_admin_call_logs_all" ON public.call_logs
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- notifications
CREATE POLICY "super_admin_notifications_all" ON public.notifications
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- -------------------------------------------------------
-- TELECALLING STAFF: scoped access
-- service_requests: read/write WHERE service_id maps to a category in their access list
-- workforce_requests: read/write WHERE category_id is in their access list
-- call_logs: read own, write own
-- NO access to financial tables (commissions, settlements, payments, commission_agreements)
-- -------------------------------------------------------

-- service_requests: telecalling can see/edit requests whose service belongs to
-- a service_category in a section that has categories in their telecalling_access.
-- More precisely: the service_category.section_id must have categories in their access.
CREATE POLICY "telecalling_service_requests_select" ON public.service_requests
  FOR SELECT USING (
    public.is_telecalling()
    AND EXISTS (
      SELECT 1
      FROM public.service_categories sc
      JOIN public.categories c ON c.section_id = sc.section_id
      WHERE sc.id = service_requests.service_id
        AND c.id IN (SELECT public.get_telecalling_categories())
    )
  );

CREATE POLICY "telecalling_service_requests_update" ON public.service_requests
  FOR UPDATE USING (
    public.is_telecalling()
    AND EXISTS (
      SELECT 1
      FROM public.service_categories sc
      JOIN public.categories c ON c.section_id = sc.section_id
      WHERE sc.id = service_requests.service_id
        AND c.id IN (SELECT public.get_telecalling_categories())
    )
  ) WITH CHECK (
    public.is_telecalling()
    AND EXISTS (
      SELECT 1
      FROM public.service_categories sc
      JOIN public.categories c ON c.section_id = sc.section_id
      WHERE sc.id = service_requests.service_id
        AND c.id IN (SELECT public.get_telecalling_categories())
    )
  );

-- workforce_requests: telecalling can see/edit WHERE category_id is in their access
CREATE POLICY "telecalling_workforce_requests_select" ON public.workforce_requests
  FOR SELECT USING (
    public.is_telecalling()
    AND category_id IN (SELECT public.get_telecalling_categories())
  );

CREATE POLICY "telecalling_workforce_requests_update" ON public.workforce_requests
  FOR UPDATE USING (
    public.is_telecalling()
    AND category_id IN (SELECT public.get_telecalling_categories())
  ) WITH CHECK (
    public.is_telecalling()
    AND category_id IN (SELECT public.get_telecalling_categories())
  );

-- call_logs: telecalling can read own and write own
CREATE POLICY "telecalling_call_logs_select" ON public.call_logs
  FOR SELECT USING (
    public.is_telecalling() AND agent_id = auth.uid()
  );

CREATE POLICY "telecalling_call_logs_insert" ON public.call_logs
  FOR INSERT WITH CHECK (
    public.is_telecalling() AND agent_id = auth.uid()
  );

-- notifications: users can read their own
CREATE POLICY "users_own_notifications" ON public.notifications
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "users_update_own_notifications" ON public.notifications
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- -------------------------------------------------------
-- STORE OWNERS: read own store data, own orders (only if approved)
-- -------------------------------------------------------
CREATE POLICY "store_owner_stores_select" ON public.stores
  FOR SELECT USING (
    owner_id = auth.uid() AND status = 'approved'
  );

CREATE POLICY "store_owner_orders_select" ON public.orders
  FOR SELECT USING (
    store_id IN (
      SELECT id FROM public.stores
      WHERE owner_id = auth.uid() AND status = 'approved'
    )
  );

CREATE POLICY "store_owner_order_items_select" ON public.order_items
  FOR SELECT USING (
    order_id IN (
      SELECT o.id FROM public.orders o
      JOIN public.stores s ON o.store_id = s.id
      WHERE s.owner_id = auth.uid() AND s.status = 'approved'
    )
  );

CREATE POLICY "store_owner_store_products_all" ON public.store_products
  FOR ALL USING (
    store_id IN (
      SELECT id FROM public.stores
      WHERE owner_id = auth.uid() AND status = 'approved'
    )
  ) WITH CHECK (
    store_id IN (
      SELECT id FROM public.stores
      WHERE owner_id = auth.uid() AND status = 'approved'
    )
  );

CREATE POLICY "store_owner_working_hours_all" ON public.store_working_hours
  FOR ALL USING (
    store_id IN (
      SELECT id FROM public.stores
      WHERE owner_id = auth.uid() AND status = 'approved'
    )
  ) WITH CHECK (
    store_id IN (
      SELECT id FROM public.stores
      WHERE owner_id = auth.uid() AND status = 'approved'
    )
  );

-- -------------------------------------------------------
-- DELIVERY PARTNERS: read own assignments (only if verified)
-- -------------------------------------------------------
CREATE POLICY "delivery_partner_assignments_select" ON public.delivery_assignments
  FOR SELECT USING (
    partner_id IN (
      SELECT id FROM public.delivery_partners
      WHERE user_id = auth.uid() AND verified = true
    )
  );

CREATE POLICY "delivery_partner_own_profile" ON public.delivery_partners
  FOR SELECT USING (user_id = auth.uid());

-- -------------------------------------------------------
-- CUSTOMERS: read own data
-- -------------------------------------------------------
CREATE POLICY "customer_own_profile" ON public.users
  FOR SELECT USING (id = auth.uid());

CREATE POLICY "customer_own_orders" ON public.orders
  FOR SELECT USING (customer_id = auth.uid());

CREATE POLICY "customer_own_order_items" ON public.order_items
  FOR SELECT USING (
    order_id IN (SELECT id FROM public.orders WHERE customer_id = auth.uid())
  );

-- -------------------------------------------------------
-- PUBLIC READ: sections, categories, products, service_categories,
-- delivery_zones, pricing_rules (needed by customer app)
-- -------------------------------------------------------
CREATE POLICY "public_read_sections" ON public.sections
  FOR SELECT USING (true);

CREATE POLICY "public_read_categories" ON public.categories
  FOR SELECT USING (true);

CREATE POLICY "public_read_products" ON public.products
  FOR SELECT USING (true);

CREATE POLICY "public_read_service_categories" ON public.service_categories
  FOR SELECT USING (true);

CREATE POLICY "public_read_delivery_zones" ON public.delivery_zones
  FOR SELECT USING (true);

CREATE POLICY "public_read_pricing_rules" ON public.pricing_rules
  FOR SELECT USING (true);

CREATE POLICY "public_read_form_field_config" ON public.form_field_config
  FOR SELECT USING (true);

CREATE POLICY "public_read_app_settings" ON public.app_settings
  FOR SELECT USING (true);
