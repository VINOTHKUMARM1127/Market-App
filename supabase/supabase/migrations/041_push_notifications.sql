-- ============================================================
-- 041_push_notifications.sql (FIXED)
-- Push tokens and notifications infrastructure
-- ============================================================
-- NOTE: public.push_tokens was already created in 014_customer_app.sql
-- with an OLDER schema (fcm_token, device_type, last_seen_at) plus its
-- own RLS policies (super_admin_push_tokens_all, customer_push_tokens_*)
-- and index (idx_push_tokens_user). That's why the original CREATE TABLE
-- failed with 42P07 "relation already exists".
--
-- functions/send-push-notification/index.ts reads `.token`, so the NEW
-- schema below (not the old fcm_token one) is what's actually needed.
-- Push tokens are cheap to lose — clients re-register on next app
-- launch — so we drop the stale table (CASCADE also removes its old
-- policies, index, and trigger) and recreate it cleanly.
-- ============================================================

DROP TABLE IF EXISTS public.push_tokens CASCADE;

-- push_tokens table
CREATE TABLE public.push_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('ios', 'android')),
  device_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, token)
);

CREATE INDEX idx_push_tokens_user ON public.push_tokens(user_id);

ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

-- Users can manage their own tokens
CREATE POLICY "users_own_push_tokens_insert" ON public.push_tokens
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "users_own_push_tokens_select" ON public.push_tokens
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "users_own_push_tokens_update" ON public.push_tokens
  FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "users_own_push_tokens_delete" ON public.push_tokens
  FOR DELETE USING (user_id = auth.uid());

-- Admin full access (needed for edge function + debugging)
CREATE POLICY "super_admin_push_tokens_all" ON public.push_tokens
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE TRIGGER set_push_tokens_updated_at
  BEFORE UPDATE ON public.push_tokens
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- notify_user helper (SECURITY DEFINER so RPCs can call it)
CREATE OR REPLACE FUNCTION public.notify_user(
  p_user_id UUID,
  p_title TEXT,
  p_body TEXT,
  p_type TEXT DEFAULT 'general',
  p_metadata JSONB DEFAULT '{}'
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_notification_id UUID;
BEGIN
  INSERT INTO public.notifications (user_id, title, body, type, metadata)
  VALUES (p_user_id, p_title, p_body, p_type, p_metadata)
  RETURNING id INTO v_notification_id;
  RETURN v_notification_id;
END;
$$;