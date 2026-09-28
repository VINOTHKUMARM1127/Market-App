-- ============================================================
-- 079_enable_realtime_tables.sql
-- Add delivery_assignments, orders and delivery_partners to the
-- supabase_realtime publication so realtime subscriptions work.
-- Safe to re-run: checks pg_publication_tables before adding.
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'delivery_assignments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.delivery_assignments;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'delivery_partners'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.delivery_partners;
  END IF;
END $$;

-- ============================================================
-- RLS review for realtime:
--
-- delivery_assignments:
--   ✓ 010: delivery_partner_assignments_select (partner reads own via partner_id)
--   ✓ 010: super_admin_delivery_assignments_all
--   These are sufficient.
--
-- orders:
--   ✓ 010: customer_own_orders (customer reads own)
--   ✓ 010: store_owner_orders_select (store owner reads store orders)
--   ✓ 010: super_admin_orders_all
--   ✓ 050: delivery_partner_can_read_assigned_orders
--   These are sufficient.
--
-- delivery_partners:
--   ✓ 010: delivery_partner_own_profile (partner reads own)
--   ✓ 010: super_admin_delivery_partners_all
--   ✓ 050: customer_can_read_assigned_partner
--   These are sufficient.
--
-- No new SELECT policies needed.
-- ============================================================
