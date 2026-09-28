-- ============================================================
-- 080_location_only_update.sql
-- Add a location-only update RPC that does NOT touch
-- location_sharing_active (is_online). The background task
-- should use this so a partner who toggled offline is not
-- flipped back online.
-- ============================================================

CREATE OR REPLACE FUNCTION public.update_delivery_location_only(
    p_lat DOUBLE PRECISION,
    p_lng DOUBLE PRECISION
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    UPDATE public.delivery_partners SET
        current_lat = p_lat,
        current_lng = p_lng,
        location_updated_at = NOW()
    WHERE user_id = auth.uid();

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Delivery partner profile not found for caller';
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_delivery_location_only(DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_delivery_location_only(DOUBLE PRECISION, DOUBLE PRECISION) TO authenticated;
