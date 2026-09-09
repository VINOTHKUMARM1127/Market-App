-- ============================================================
-- 050_delivery_partner_order_rls.sql
-- RLS policies for delivery partner order reads and customer partner reads
-- ============================================================

-- 1. Delivery partners can read orders assigned to them
CREATE POLICY "delivery_partner_can_read_assigned_orders" ON public.orders
  FOR SELECT USING (
    id IN (
      SELECT order_id FROM public.delivery_assignments
      WHERE partner_id IN (
        SELECT id FROM public.delivery_partners WHERE user_id = auth.uid()
      )
    )
  );

-- 2. Customers can read the delivery partner assigned to their orders
CREATE POLICY "customer_can_read_assigned_partner" ON public.delivery_partners
  FOR SELECT USING (
    id IN (
      SELECT partner_id FROM public.delivery_assignments
      WHERE order_id IN (
        SELECT id FROM public.orders WHERE customer_id = auth.uid()
      )
    )
  );
