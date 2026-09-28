-- ============================================================
-- 061_schedule_reconcile_edge_function.sql
-- 1. Enable pg_net extension
-- 2. Create function to invoke reconcile edge function via pg_net
-- 3. Replace cancel-stale-razorpay cron job with edge function invocation
-- ============================================================

-- 1. Enable pg_net
-- Ensure pg_net is available. Requires Supabase Pro plan or local environment.
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_net;
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'Failed to create pg_net extension. It may not be available on your current plan.';
END $$;


-- 2. Create function to invoke edge function
CREATE OR REPLACE FUNCTION public.invoke_reconcile_edge_function()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_url TEXT;
    v_anon_key TEXT;
    v_request_id BIGINT;
BEGIN
    -- Try to get URL and Key from current settings (works on Supabase hosted)
    v_url := current_setting('app.settings.supabase_url', true);
    v_anon_key := current_setting('app.settings.service_role_key', true);

    -- Fallback for local development or if settings are missing
    IF v_url IS NULL OR v_url = '' THEN
        -- Replace with your actual local/hosted URL if needed, e.g., 'http://host.docker.internal:54321'
        RAISE NOTICE 'app.settings.supabase_url is not set. Please ensure it is configured.';
        RETURN;
    END IF;
    
    IF v_anon_key IS NULL OR v_anon_key = '' THEN
        RAISE NOTICE 'app.settings.service_role_key is not set. Please ensure it is configured.';
        RETURN;
    END IF;

    v_url := v_url || '/functions/v1/reconcile-razorpay-payments';

    -- Fire-and-forget HTTP POST via pg_net
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
        SELECT net.http_post(
            url := v_url,
            headers := jsonb_build_object(
                'Authorization', 'Bearer ' || v_anon_key,
                'Content-Type', 'application/json'
            ),
            body := '{}'::jsonb
        ) INTO v_request_id;
        
        RAISE NOTICE 'Invoked reconcile-razorpay-payments edge function via pg_net with request ID: %', v_request_id;
    ELSE
        RAISE NOTICE 'pg_net extension is not installed. Cannot invoke edge function.';
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.invoke_reconcile_edge_function FROM PUBLIC;


-- 3. Replace cancel-stale-razorpay cron job with edge function invocation
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        -- Remove the old job that blindly called the DB function
        PERFORM cron.unschedule('cancel-stale-razorpay');
        
        -- Schedule the new job to call the edge function every 3 minutes
        PERFORM cron.schedule('reconcile-razorpay-payments', '*/3 * * * *', 'SELECT public.invoke_reconcile_edge_function()');
        
        RAISE NOTICE 'Successfully scheduled reconcile-razorpay-payments via pg_cron.';
    ELSE
        RAISE NOTICE 'pg_cron extension not found. The reconciliation job was not scheduled.';
    END IF;
END $$;
