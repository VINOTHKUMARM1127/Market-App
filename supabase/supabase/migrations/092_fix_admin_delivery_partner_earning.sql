-- ============================================================
-- 092_fix_admin_delivery_partner_earning.sql
-- Fix is_admin() to public.is_super_admin() in admin_set_delivery_partner_earning
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_set_delivery_partner_earning(
  p_order_id UUID,
  p_earning NUMERIC(10,2)
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only admins can set delivery partner earning';
  END IF;

  UPDATE public.orders
  SET delivery_partner_earning = p_earning
  WHERE id = p_order_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_delivery_partner_earning(UUID, NUMERIC) TO authenticated;

NOTIFY pgrst, 'reload schema';
