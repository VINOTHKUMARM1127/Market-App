-- ============================================================
-- 055_lock_sensitive_user_columns.sql
-- 1. Revoke UPDATE on verification_status and role from clients
-- 2. Create admin_override_verification RPC
-- ============================================================

-- 1. Lock down sensitive columns
REVOKE UPDATE (verification_status, role) ON public.users FROM authenticated, anon;

-- 2. Create atomic admin override RPC
CREATE OR REPLACE FUNCTION public.admin_override_verification(
  p_user_id UUID,
  p_reason TEXT
) RETURNS public.verification_status
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_prev public.verification_status;
  v_new  public.verification_status;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can override verification status';
  END IF;
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'A reason is required';
  END IF;

  SELECT verification_status INTO v_prev
  FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  v_new := CASE WHEN v_prev = 'verified' THEN 'non_verified' ELSE 'verified' END;

  UPDATE public.users SET verification_status = v_new WHERE id = p_user_id;

  INSERT INTO public.verification_overrides
    (user_id, previous_status, new_status, reason, overridden_by)
  VALUES (p_user_id, v_prev, v_new, p_reason, auth.uid());

  RETURN v_new;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_override_verification FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_override_verification TO authenticated;
