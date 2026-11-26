-- Historical filename. The active customer handoff API is public.get_delivery_code in later migrations.
-- ============================================================
-- 089_delivery_partner_order_rls_fix.sql
-- Fix partner order RLS nested query issue
-- ============================================================

-- 1. Fix RLS on orders to ensure partner can read them reliably without nested RLS failure
CREATE OR REPLACE FUNCTION public.is_delivery_partner_for_order(p_order_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.delivery_assignments da
    JOIN public.delivery_partners dp ON dp.id = da.partner_id
    WHERE da.order_id = p_order_id
      AND dp.user_id = auth.uid()
      AND da.status != 'cancelled'
  );
END;
$$;

DROP POLICY IF EXISTS "delivery_partner_can_read_assigned_orders" ON public.orders;
CREATE POLICY "delivery_partner_can_read_assigned_orders" ON public.orders
  FOR SELECT USING (
    public.is_delivery_partner_for_order(id)
  );

NOTIFY pgrst, 'reload schema';
