-- ============================================================
-- 018_role_world_guard.sql
-- Enforce separation of Consumer vs Business worlds at the DB level
-- ============================================================

-- 1. Logging table for admin visibility
CREATE TABLE IF NOT EXISTS public.world_conflict_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    attempted_world TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.world_conflict_attempts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super_admin_world_conflict_attempts_select" ON public.world_conflict_attempts
  FOR SELECT USING (public.is_super_admin());
-- No INSERT/UPDATE/DELETE policy for any client role — rows are only ever
-- written by the SECURITY DEFINER functions below, which bypass RLS.

-- 2. Store registration guard
CREATE OR REPLACE FUNCTION public.register_as_store(
    p_name TEXT,
    p_section_id UUID,
    p_address TEXT,
    p_owner_phone TEXT,
    p_owner_email TEXT,
    p_lat DOUBLE PRECISION DEFAULT NULL,
    p_lng DOUBLE PRECISION DEFAULT NULL
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_has_delivery BOOLEAN;
    v_store_id UUID;
BEGIN
    SELECT EXISTS(
        SELECT 1 FROM public.delivery_partners WHERE user_id = v_user_id
    ) INTO v_has_delivery;

    IF v_has_delivery THEN
        INSERT INTO public.world_conflict_attempts (user_id, attempted_world)
        VALUES (v_user_id, 'store_owner');

        RAISE EXCEPTION 'WORLD_CONFLICT: This email is already registered as a delivery partner account. Please use a different email to register a store or service.';
    END IF;

    INSERT INTO public.stores (name, section_id, owner_id, address, owner_phone, owner_email, lat, lng, status)
    VALUES (p_name, p_section_id, v_user_id, p_address, p_owner_phone, p_owner_email, p_lat, p_lng, 'pending')
    RETURNING id INTO v_store_id;

    RETURN json_build_object('success', true, 'store_id', v_store_id);
END;
$$;

-- 3. Service provider registration guard
CREATE OR REPLACE FUNCTION public.register_as_service_provider(
    p_name TEXT,
    p_phone TEXT
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_has_delivery BOOLEAN;
    v_provider_id UUID;
BEGIN
    SELECT EXISTS(
        SELECT 1 FROM public.delivery_partners WHERE user_id = v_user_id
    ) INTO v_has_delivery;

    IF v_has_delivery THEN
        INSERT INTO public.world_conflict_attempts (user_id, attempted_world)
        VALUES (v_user_id, 'service_provider');

        RAISE EXCEPTION 'WORLD_CONFLICT: This email is already registered as a delivery partner account. Please use a different email to register a store or service.';
    END IF;

    INSERT INTO public.service_providers (name, user_id, phone, status)
    VALUES (p_name, v_user_id, p_phone, 'pending')
    RETURNING id INTO v_provider_id;

    RETURN json_build_object('success', true, 'provider_id', v_provider_id);
END;
$$;

-- 4. Delivery partner registration guard
-- Matches the REAL delivery_partners columns (004_delivery.sql): name, phone,
-- aadhar_url, license_url — NOT vehicle_number/driving_license_number/address,
-- which don't exist on this table.
CREATE OR REPLACE FUNCTION public.register_as_delivery_partner(
    p_name TEXT,
    p_phone TEXT,
    p_aadhar_url TEXT DEFAULT NULL,
    p_license_url TEXT DEFAULT NULL
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_has_business BOOLEAN;
    v_partner_id UUID;
BEGIN
    SELECT EXISTS(
        SELECT 1 FROM public.stores WHERE owner_id = v_user_id
        UNION ALL
        SELECT 1 FROM public.service_providers WHERE user_id = v_user_id
    ) INTO v_has_business;

    IF v_has_business THEN
        INSERT INTO public.world_conflict_attempts (user_id, attempted_world)
        VALUES (v_user_id, 'delivery_partner');

        RAISE EXCEPTION 'WORLD_CONFLICT: This email is already registered as a store/service-provider account. Please use a different email to register as a delivery partner.';
    END IF;

    INSERT INTO public.delivery_partners (user_id, name, phone, aadhar_url, license_url, kyc_status, verified)
    VALUES (v_user_id, p_name, p_phone, p_aadhar_url, p_license_url, 'pending', false)
    RETURNING id INTO v_partner_id;

    RETURN json_build_object('success', true, 'partner_id', v_partner_id);
END;
$$;