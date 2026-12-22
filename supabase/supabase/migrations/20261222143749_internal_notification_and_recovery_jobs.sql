BEGIN;
-- Short-lived, single-use dispatch tickets. Never put a service key in pg_net.
CREATE TABLE market_private.edge_jobs (
  ticket uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handler text NOT NULL,
  notification_id uuid,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '2 minutes'
);
ALTER TABLE market_private.edge_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON market_private.edge_jobs FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.claim_edge_job(p_ticket uuid, p_handler text)
RETURNS TABLE(notification_id uuid) LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM market_private.edge_jobs j
  WHERE j.ticket=p_ticket AND j.handler=p_handler AND j.expires_at>now()
  RETURNING j.notification_id;
$$;
REVOKE ALL ON FUNCTION public.claim_edge_job(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_edge_job(uuid,text) TO service_role;

CREATE FUNCTION market_private.dispatch_edge_job(handler text, notification_id uuid DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  request_ticket uuid;
  project_url text;
BEGIN
  SELECT decrypted_secret INTO project_url FROM vault.decrypted_secrets WHERE name='door2life_project_url';
  IF project_url IS NULL THEN RETURN NULL; END IF;
  IF handler NOT IN ('send-push-notification','reconcile-razorpay-payments') THEN
    RAISE EXCEPTION 'Invalid job';
  END IF;
  DELETE FROM market_private.edge_jobs WHERE expires_at<=now();
  INSERT INTO market_private.edge_jobs(handler,notification_id) VALUES ($1,$2)
    RETURNING ticket INTO request_ticket;
  RETURN net.http_post(url:=project_url || '/functions/v1/' || handler,
    body:=jsonb_build_object('ticket',request_ticket), timeout_milliseconds:=50000);
END;
$$;
REVOKE ALL ON FUNCTION market_private.dispatch_edge_job(text,uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION market_private.push_new_notification() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM market_private.dispatch_edge_job('send-push-notification',NEW.id);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not enqueue notification, SQLSTATE %', SQLSTATE;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION market_private.push_new_notification() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER push_new_notification AFTER INSERT ON public.notifications
FOR EACH ROW EXECUTE FUNCTION market_private.push_new_notification();

SELECT cron.schedule('door2life-payment-recovery','*/5 * * * *',
  $job$SELECT market_private.dispatch_edge_job('reconcile-razorpay-payments')$job$);
NOTIFY pgrst, 'reload schema';
COMMIT;
