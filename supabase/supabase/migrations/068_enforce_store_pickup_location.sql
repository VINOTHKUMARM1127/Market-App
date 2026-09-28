-- ============================================================
-- 068_enforce_store_pickup_location.sql
-- Harden store approval: reject approval if the store is
-- self-fulfilled and missing pickup coordinates.
-- Also reject switching from commission_only to self-fulfilled
-- if coordinates are missing.
-- ============================================================

CREATE OR REPLACE FUNCTION public.enforce_store_location_on_approve()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- 1. Check when approving a self-fulfilled store
    IF NEW.status = 'approved' AND NEW.fulfillment_mode = 'self_fulfilled' THEN
        IF NEW.lat IS NULL OR NEW.lng IS NULL THEN
            RAISE EXCEPTION 'LOCATION_REQUIRED: Self-fulfilled stores must have a pickup location set before approval.';
        END IF;
    END IF;

    -- 2. Check when switching an approved store to self-fulfilled
    IF NEW.fulfillment_mode = 'self_fulfilled' AND NEW.status = 'approved' THEN
        IF NEW.lat IS NULL OR NEW.lng IS NULL THEN
            RAISE EXCEPTION 'LOCATION_REQUIRED: Cannot switch an approved store to self-fulfilled without setting a pickup location first.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_store_update_enforce_location ON public.stores;
CREATE TRIGGER on_store_update_enforce_location
BEFORE UPDATE ON public.stores
FOR EACH ROW
EXECUTE FUNCTION public.enforce_store_location_on_approve();

-- ============================================================
-- AUDIT QUERY (Run manually in Supabase SQL Editor if needed):
-- 
-- SELECT id, name, address, fulfillment_mode, status, lat, lng
-- FROM public.stores
-- WHERE status = 'approved'
--   AND fulfillment_mode = 'self_fulfilled'
--   AND (lat IS NULL OR lng IS NULL);
-- ============================================================
