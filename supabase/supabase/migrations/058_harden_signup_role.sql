-- ============================================================
-- 058_harden_signup_role.sql
-- SECURITY FIX: Close role-escalation at account-creation time
--
-- Problem:  handle_new_user() reads `role` from raw_user_meta_data,
--           so any client can pass role:"super_admin" at signup and
--           receive that role the moment email is confirmed.
--
-- Fix:
--   1. Rewrite handle_new_user() to ALWAYS insert role = 'customer',
--      completely ignoring any `role` value in raw_user_meta_data.
--   2. Add admin_create_privileged_user() RPC — the ONLY legitimate
--      way to create telecalling / super_admin accounts. Callable
--      only by an existing super_admin.
--
-- Related:  Migration 055 locked UPDATE on role/verification_status
--           columns (post-creation). This migration closes the hole
--           at creation time.
-- ============================================================

-- -------------------------------------------------------
-- 1. Rewrite the signup trigger function
--    Role is always 'customer'. Period.
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only create the public profile once email is confirmed
  IF NEW.email_confirmed_at IS NOT NULL THEN
    -- Guard against duplicate inserts on repeated UPDATE triggers
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = NEW.id) THEN
      INSERT INTO public.users (id, email, name, role)
      VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'name', ''),
        'customer'                         -- ← hardcoded, NOT from metadata
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- The trigger definition itself is unchanged (AFTER INSERT OR UPDATE
-- OF email_confirmed_at), but let's be explicit for clarity:
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- -------------------------------------------------------
-- 2. Admin-only RPC: create a telecalling or super_admin user
--
--    This function:
--      a) Verifies the caller is an existing super_admin.
--      b) Creates the auth.users row (with email already confirmed).
--      c) Creates the auth.identities row (required by GoTrue).
--      d) Creates the public.users row with the requested role.
--         (It inserts into public.users DIRECTLY so the trigger's
--          hardcoded 'customer' role is bypassed intentionally.)
--      e) Returns the new user's id.
--
--    The trigger WILL also fire (because we inserted into auth.users
--    with email_confirmed_at set), but its INSERT is guarded by
--    IF NOT EXISTS, so the direct insert below wins.
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_create_privileged_user(
  p_email    TEXT,
  p_password TEXT,
  p_name     TEXT,
  p_role     public.user_role
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id  UUID := auth.uid();
  v_new_id     UUID := gen_random_uuid();
BEGIN
  -- ── Gate: caller must be super_admin ──
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super_admin users can create privileged accounts';
  END IF;

  -- ── Gate: only elevated roles allowed ──
  IF p_role NOT IN ('super_admin', 'telecalling') THEN
    RAISE EXCEPTION 'Use normal signup for role "%". This RPC is only for super_admin and telecalling.', p_role;
  END IF;

  -- ── Gate: basic input validation ──
  IF p_email IS NULL OR btrim(p_email) = '' THEN
    RAISE EXCEPTION 'Email is required';
  END IF;
  IF p_password IS NULL OR length(p_password) < 6 THEN
    RAISE EXCEPTION 'Password must be at least 6 characters';
  END IF;

  -- ── Check for duplicate email ──
  IF EXISTS (SELECT 1 FROM auth.users WHERE email = p_email) THEN
    RAISE EXCEPTION 'A user with email "%" already exists', p_email;
  END IF;

  -- ── Step 1: Insert into public.users FIRST (before auth.users)
  --    so that when the trigger fires on auth.users INSERT it finds
  --    the row already exists and skips its own INSERT.
  INSERT INTO public.users (id, email, name, role)
  VALUES (v_new_id, p_email, COALESCE(p_name, ''), p_role);

  -- ── Step 2: Create the auth.users row ──
  --    email_confirmed_at is set so the account is immediately active.
  --    All GoTrue string columns are set to '' to avoid NULL→string errors.
  INSERT INTO auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    confirmation_token,
    recovery_token,
    email_change,
    email_change_token_new,
    email_change_token_current,
    phone_change,
    phone_change_token,
    reauthentication_token,
    is_sso_user,
    is_anonymous,
    created_at,
    updated_at
  ) VALUES (
    v_new_id,
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',                                       -- GoTrue role, not app role
    p_email,
    crypt(p_password, gen_salt('bf')),
    now(),                                                 -- immediately confirmed
    jsonb_build_object('provider', 'email', 'providers', ARRAY['email']),
    jsonb_build_object('name', COALESCE(p_name, ''), 'role', p_role::text),
    '', '', '', '', '', '', '', '',                        -- GoTrue string columns
    false,
    false,
    now(),
    now()
  );

  -- ── Step 3: Create auth.identities row (GoTrue requirement) ──
  INSERT INTO auth.identities (
    id,
    provider_id,
    user_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  ) VALUES (
    gen_random_uuid(),
    v_new_id::text,
    v_new_id,
    jsonb_build_object('sub', v_new_id::text, 'email', p_email),
    'email',
    now(),
    now(),
    now()
  );

  RETURN v_new_id;
END;
$$;

-- Permissions: only authenticated users can call, but the function
-- body re-checks is_super_admin() so non-admins get an exception.
REVOKE ALL ON FUNCTION public.admin_create_privileged_user FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_create_privileged_user TO authenticated;
