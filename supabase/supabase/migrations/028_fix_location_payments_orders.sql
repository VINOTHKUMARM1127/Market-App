-- ============================================================
-- 028_fix_location_payments_orders.sql
-- Three critical fixes:
--   1. Add missing location_updated_at column to delivery_partners
--      (021 was supposed to add it but never applied to live DB).
--   2. Add customer INSERT policy on payments table
--      (checkout is broken — both COD and Razorpay insert fail).
--   3. Add confirm_paid_order() RPC so order confirmation happens
--      server-side after payment, not via a client-side direct write.
-- ============================================================

-- -------------------------------------------------------
-- FIX 1 (Prompt 1): Add missing location_updated_at column
-- The update_delivery_location() RPC (rebuilt in 025) writes to
-- this column on every call. Without it, every Go Online/Offline
-- toggle and every background GPS ping fails with:
--   "column location_updated_at of relation delivery_partners does not exist"
-- -------------------------------------------------------
ALTER TABLE public.delivery_partners
ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMPTZ DEFAULT NOW();

-- -------------------------------------------------------
-- FIX 2 (Prompt 2): Customer payments INSERT policy
-- payments table has RLS enabled (010) but only:
--   - super_admin_payments_all (ALL for admins)
--   - customer_payments_select (SELECT via order ownership, from 014)
-- No INSERT policy exists, so both COD (CheckoutScreen.js) and
-- Razorpay (PaymentScreen.js) payment inserts fail with RLS violation.
--
-- The policy scopes inserts to orders owned by the calling customer.
-- No UNIQUE constraint on order_id — PaymentScreen.js legitimately
-- inserts a 'failed' row on errors for retry tracking.
-- -------------------------------------------------------
CREATE POLICY "customer_payments_insert" ON public.payments
  FOR INSERT WITH CHECK (
    order_id IN (
      SELECT id FROM public.orders WHERE customer_id = auth.uid()
    )
  );

-- -------------------------------------------------------
-- FIX 3 (Prompt 4): Server-side order confirmation RPC
-- PaymentScreen.js was directly doing:
--   supabase.from('orders').update({ status: 'confirmed' })
-- but no customer UPDATE policy on orders exists — it silently
-- matches 0 rows. Instead, we provide a SECURITY DEFINER RPC
-- that only confirms an order if:
--   a) a 'captured' payment exists for that order_id
--   b) the order belongs to the calling customer
--   c) the order is currently 'pending'
--
-- COD orders stay 'pending' — the seller confirms them via
-- the existing update_order_status() RPC (017), which is the
-- standard seller workflow for self-fulfilled stores.
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_paid_order(p_order_id UUID)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    -- Verify a captured payment exists for this order
    IF NOT EXISTS (
        SELECT 1 FROM public.payments
        WHERE order_id = p_order_id AND status = 'captured'
    ) THEN
        RAISE EXCEPTION 'No captured payment found for this order';
    END IF;

    -- Only confirm if the order belongs to the caller and is pending
    UPDATE public.orders
    SET status = 'confirmed'
    WHERE id = p_order_id
      AND customer_id = auth.uid()
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found, not yours, or not in pending status';
    END IF;
END;
$$;
