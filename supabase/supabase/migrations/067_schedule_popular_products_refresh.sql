-- ============================================================
-- 067_schedule_popular_products_refresh.sql
-- Schedule hourly refresh of the popular_products materialized view.
--
-- The view (created in 035) counts orders from the last 30 days,
-- but has no automatic refresh. Without a cron job it goes stale
-- and recommendations / "popular" feeds show outdated data.
--
-- Uses the existing refresh_popular_products() function which does
--   REFRESH MATERIALIZED VIEW CONCURRENTLY public.popular_products;
-- The CONCURRENTLY keyword means reads are never blocked.
-- ============================================================

BEGIN;

-- Safe scheduling: only if pg_cron extension is available.
-- On environments without pg_cron (local/free-tier) a NOTICE is raised.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        -- Remove existing job if it exists to avoid duplicates on re-run
        BEGIN
            PERFORM cron.unschedule('refresh-popular-products');
        EXCEPTION WHEN OTHERS THEN
            -- Job didn't exist yet — that's fine
            NULL;
        END;

        -- Schedule hourly at minute 15 (avoids piling on top of other :00 jobs)
        PERFORM cron.schedule(
            'refresh-popular-products',
            '15 * * * *',
            'SELECT public.refresh_popular_products()'
        );

        RAISE NOTICE 'Scheduled hourly refresh of popular_products via pg_cron.';
    ELSE
        RAISE NOTICE 'pg_cron extension not found. popular_products refresh was NOT scheduled.';
    END IF;
END $$;

COMMIT;
