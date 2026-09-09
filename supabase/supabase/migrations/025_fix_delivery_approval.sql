-- ============================================================
-- 025_fix_delivery_approval.sql
-- Fix three compounding bugs around delivery_partners.location_sharing_active:
--   1. Approval deadlock: registration never sets location_sharing_active,
--      but admin requires it before approving.
--   2. Broken 2-arg update_delivery_location() overload writes to
--      non-existent columns (current_latitude/current_longitude).
--   3. (App-side only) Direct table .update() that RLS rejects.
-- ============================================================

-- -------------------------------------------------------
-- PHASE 2: Drop the broken 2-argument overload of update_delivery_location.
-- 021_location_tracking.sql created this overload with wrong column names
-- (current_latitude/current_longitude instead of current_lat/current_lng).
-- Postgres keeps both overloads side-by-side — we must drop by exact signature.
-- -------------------------------------------------------
DROP FUNCTION IF EXISTS public.update_delivery_location(double precision, double precision);

-- Recreate the correct 3-argument version.
-- Merges the original intent from 017_provider_app.sql (3 params, correct columns)
-- with the location_updated_at column added by 021_location_tracking.sql.
CREATE OR REPLACE FUNCTION public.update_delivery_location(
    p_lat DOUBLE PRECISION,
    p_lng DOUBLE PRECISION,
    p_location_sharing_active BOOLEAN
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    UPDATE public.delivery_partners SET
        current_lat = p_lat,
        current_lng = p_lng,
        location_sharing_active = p_location_sharing_active,
        location_updated_at = NOW()
    WHERE user_id = auth.uid();

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Delivery partner profile not found for caller';
    END IF;
END;
$$;

-- -------------------------------------------------------
-- PHASE 1: Extend register_as_delivery_partner() to accept a GPS fix
-- and set location_sharing_active = true at registration time.
-- This breaks the deadlock: the admin check (documentsComplete AND
-- location_sharing_active) can now pass immediately after signup.
--
-- Drop the old 4-param overload first — otherwise Postgres keeps both
-- signatures side-by-side and calls become ambiguous ("function is not
-- unique"), the same class of bug we just fixed for update_delivery_location.
-- -------------------------------------------------------
DROP FUNCTION IF EXISTS public.register_as_delivery_partner(text, text, text, text);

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
