-- ============================================================
-- 088_delivery_partner_customer_rls.sql
-- Allow delivery partners to read customer info for their
-- active (non-cancelled) assignments.
-- ============================================================
-- Root cause: fetchActiveAssignment embeds
--   customer:users!customer_id(phone, name)
-- but no RLS policy lets a delivery partner SELECT a customer's
-- row on public.users.  Only customer_own_profile (id = auth.uid())
-- and super_admin policies exist, so the embedded join silently
-- returns null for the customer object.
-- ============================================================

-- A delivery partner may SELECT a users row only when that user is
-- the customer_id of an order they have a non-cancelled
-- delivery_assignments row for.
DROP POLICY IF EXISTS "delivery_partner_can_read_assigned_customer" ON public.users;
CREATE POLICY "delivery_partner_can_read_assigned_customer"
ON public.users
FOR SELECT USING (
  id IN (
    SELECT o.customer_id
    FROM public.orders o
    INNER JOIN public.delivery_assignments da ON da.order_id = o.id
    INNER JOIN public.delivery_partners dp ON dp.id = da.partner_id
    WHERE dp.user_id = auth.uid()
      AND da.status != 'cancelled'
  )
);

-- PostgREST caches the schema; force a reload so the new policy
-- is picked up without restarting the server.
NOTIFY pgrst, 'reload schema';