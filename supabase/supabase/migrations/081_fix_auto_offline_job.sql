-- ============================================================
-- 081_fix_auto_offline_job.sql
-- Fix the auto-offline pg_cron job:
-- 1. Safely re-register the job
-- 2. Skip partners with an active delivery assignment
-- ============================================================

-- Ensure pg_cron is enabled
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Recreate the function to skip partners with active deliveries
CREATE OR REPLACE FUNCTION public.mark_stale_partners_offline()
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    UPDATE public.delivery_partners dp
    SET location_sharing_active = false
    WHERE dp.location_sharing_active = true
      AND dp.location_updated_at < (NOW() - INTERVAL '5 minutes')
      -- Skip partners who currently have an active assignment
      AND NOT EXISTS (
        SELECT 1 FROM public.delivery_assignments da
        WHERE da.partner_id = dp.id
          AND da.status IN ('assigned', 'picked_up', 'in_transit')
      );
END;
$$;

-- Safely unschedule old job (wrapped to avoid abort on failure)
DO $$
BEGIN
  PERFORM cron.unschedule('offline_stale_partners');
EXCEPTION
  WHEN OTHERS THEN
    -- Job may not exist, that's fine
    NULL;
END $$;

-- Schedule the job again - runs every minute
SELECT cron.schedule('offline_stale_partners', '* * * * *', 'SELECT public.mark_stale_partners_offline()');
