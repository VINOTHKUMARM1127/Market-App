-- ============================================================
-- 013_create_admin.sql
-- Create initial super admin user (run after other migrations)
--
-- FIX (2026-08-03): the original version of this migration only set
-- 11 columns on auth.users. Columns GoTrue's Go code always scans as
-- plain strings — confirmation_token, recovery_token, email_change,
-- email_change_token_new, email_change_token_current, phone_change,
-- phone_change_token, reauthentication_token — were left NULL, which
-- made every password-grant login 500 ("converting NULL to a string
-- is unsupported"). This version sets them all to '' explicitly, and
-- is guarded so re-running it on an existing DB is a no-op instead of
-- creating a duplicate row.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
DECLARE
  new_user_id uuid := gen_random_uuid();
BEGIN
  -- Safe to re-run: skip if this admin already exists
  IF EXISTS (SELECT 1 FROM auth.users WHERE email = 'vinomaddy2711@gmail.com') THEN
    RAISE NOTICE 'Admin user vinomaddy2711@gmail.com already exists, skipping.';
    RETURN;
  END IF;

  -- Insert into Supabase Auth table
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
    new_user_id,
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'vinomaddy2711@gmail.com',
    crypt('Vino@123', gen_salt('bf')),
    now(),
    '{"provider": "email", "providers": ["email"]}',
    '{"name": "Vino Admin", "role": "super_admin"}',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    false,
    false,
    now(),
    now()
  );

  -- Insert into identities table (required by Supabase Auth / GoTrue)
  -- provider_id is NOT NULL on current Supabase schema — must be set explicitly.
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
    new_user_id::text,
    new_user_id,
    format('{"sub":"%s","email":"%s"}', new_user_id::text, 'vinomaddy2711@gmail.com')::jsonb,
    'email',
    now(),
    now(),
    now()
  );

  -- The `on_auth_user_created` trigger from 011_triggers_functions.sql
  -- will fire on this insert and create the matching public.users row
  -- with role = 'super_admin', from raw_user_meta_data above.

END $$;