-- ============================================================
-- 082_fix_owner_stock_pickup_point.sql
-- Update resolve_order_pickup_point to prioritize the Admin
-- Store's location for Owner Stock orders.
-- ============================================================

CREATE OR REPLACE FUNCTION public.resolve_order_pickup_point(p_order_id UUID)
RETURNS TABLE (lat DOUBLE PRECISION, lng DOUBLE PRECISION, address TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_store_lat DOUBLE PRECISION;
    v_store_lng DOUBLE PRECISION;
    v_store_address TEXT;
    v_is_admin_store BOOLEAN;
    v_admin_store_lat DOUBLE PRECISION;
    v_admin_store_lng DOUBLE PRECISION;
    v_admin_store_address TEXT;
    v_warehouse_address TEXT;
    v_warehouse_lat DOUBLE PRECISION;
    v_warehouse_lng DOUBLE PRECISION;
BEGIN
    -- Pull the order's store location (if any)
    SELECT s.lat, s.lng, s.address, s.is_admin_store
    INTO v_store_lat, v_store_lng, v_store_address, v_is_admin_store
    FROM public.orders o
    LEFT JOIN public.stores s ON s.id = o.store_id
    WHERE o.id = p_order_id;

    -- Pull the Admin Store's location as the primary fallback for Owner Stock
    SELECT s.lat, s.lng, s.address
    INTO v_admin_store_lat, v_admin_store_lng, v_admin_store_address
    FROM public.stores s
    WHERE s.is_admin_store = true
    LIMIT 1;

    -- Pull the app_settings as the final fallback
    SELECT (value#>>'{}')::TEXT INTO v_warehouse_address FROM public.app_settings WHERE key = 'warehouse_address';
    SELECT (value#>>'{}')::DOUBLE PRECISION INTO v_warehouse_lat FROM public.app_settings WHERE key = 'warehouse_lat';
    SELECT (value#>>'{}')::DOUBLE PRECISION INTO v_warehouse_lng FROM public.app_settings WHERE key = 'warehouse_lng';

    -- If the order explicitly belongs to a store (and has coords), use them.
    -- (Even if it's the Admin Store, it will use these).
    IF v_store_lat IS NOT NULL AND v_store_lng IS NOT NULL THEN
        RETURN QUERY SELECT v_store_lat, v_store_lng, v_store_address;
        RETURN;
    END IF;

    -- If we get here, the order either has no store_id (old Owner Stock),
    -- or its store has no coordinates.
    -- If we have an Admin Store with coordinates, use that.
    IF v_admin_store_lat IS NOT NULL AND v_admin_store_lng IS NOT NULL THEN
        RETURN QUERY SELECT v_admin_store_lat, v_admin_store_lng, v_admin_store_address;
        RETURN;
    END IF;

    -- Final fallback to app_settings
    RETURN QUERY SELECT v_warehouse_lat, v_warehouse_lng, v_warehouse_address;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.resolve_order_pickup_point(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_order_pickup_point(UUID) TO authenticated;
