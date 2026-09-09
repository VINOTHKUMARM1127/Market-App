-- ============================================================
-- 026_enforce_delivery_location.sql
-- Harden register_as_delivery_partner(): reject registration if
-- p_lat or p_lng is NULL.  The app UI already enforces this, but
-- the RPC is SECURITY DEFINER and callable directly — a raw API
-- call could bypass the client check and create a partner with
-- location_sharing_active = true but no actual coordinates.
-- ============================================================

CREATE OR REPLACE FUNCTION public.register_as_delivery_partner(
    p_name TEXT,
    p_phone TEXT,
    p_aadhar_url TEXT DEFAULT NULL,
    p_license_url TEXT DEFAULT NULL,
    p_lat DOUBLE PRECISION DEFAULT NULL,
    p_lng DOUBLE PRECISION DEFAULT NULL
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_has_business BOOLEAN;
    v_partner_id UUID;
BEGIN
    -- Enforce location requirement at the data layer, not just the UI
    IF p_lat IS NULL OR p_lng IS NULL THEN
        RAISE EXCEPTION 'Location is required to register as a delivery partner.';
    END IF;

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

    INSERT INTO public.delivery_partners (
        user_id, name, phone, aadhar_url, license_url,
        current_lat, current_lng, location_sharing_active,
        kyc_status, verified
    )
    VALUES (
        v_user_id, p_name, p_phone, p_aadhar_url, p_license_url,
        p_lat, p_lng, true,
        'pending', false
    )
    RETURNING id INTO v_partner_id;

    RETURN json_build_object('success', true, 'partner_id', v_partner_id);
END;
$$;
