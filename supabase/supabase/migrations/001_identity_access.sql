-- ============================================================
-- 001_identity_access.sql
-- Users profile table + telecalling access scoping
-- ============================================================

-- Custom types
CREATE TYPE public.user_role AS ENUM (
  'super_admin',
  'telecalling',
  'customer',
  'store_owner',
  'delivery_partner'
);

CREATE TYPE public.verification_status AS ENUM (
  'non_verified',
  'verified'
);

-- Users profile table (extends auth.users)
CREATE TABLE public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT,
  phone TEXT,
  email TEXT,
  role public.user_role NOT NULL DEFAULT 'customer',
  avatar TEXT,
  verification_status public.verification_status NOT NULL DEFAULT 'non_verified',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index on role for RLS policy lookups
CREATE INDEX idx_users_role ON public.users(role);
CREATE INDEX idx_users_verification_status ON public.users(verification_status);
CREATE INDEX idx_users_phone ON public.users(phone);

-- Telecalling category access scoping
CREATE TABLE public.telecalling_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  category_id UUID NOT NULL, -- FK added after categories table exists
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, category_id)
);

CREATE INDEX idx_telecalling_access_user ON public.telecalling_access(user_id);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
