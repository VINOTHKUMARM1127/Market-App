-- ============================================================
-- 021_location_tracking.sql
-- Add proper location tracking for delivery partners
-- ============================================================

-- 1. Add location_updated_at to delivery_partners
ALTER TABLE public.delivery_partners
ADD COLUMN location_updated_at TIMESTAMPTZ DEFAULT NOW();

-- 2. Create RPC to update location
CREATE OR REPLACE FUNCTION public.update_delivery_location(
    p_lat DOUBLE PRECISION,
    p_lng DOUBLE PRECISION
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    UPDATE public.delivery_partners
    SET current_latitude = p_lat,
        current_longitude = p_lng,
        location_updated_at = NOW()
    WHERE user_id = v_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Delivery partner record not found';
    END IF;

    RETURN json_build_object('success', true);
END;
$$;

-- 3. Create RPC to forcefully offline stale partners
CREATE OR REPLACE FUNCTION public.mark_stale_partners_offline()
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    UPDATE public.delivery_partners
    SET location_sharing_active = false
    WHERE location_sharing_active = true
      AND location_updated_at < (NOW() - INTERVAL '5 minutes');
END;
$$;

-- Attempt to schedule the cleanup via pg_cron
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.unschedule('offline_stale_partners');
  PERFORM cron.schedule('offline_stale_partners', '* * * * *', 'SELECT public.mark_stale_partners_offline()');
EXCEPTION
  WHEN OTHERS THEN
    -- Ignore if no permissions for cron
END $$;
