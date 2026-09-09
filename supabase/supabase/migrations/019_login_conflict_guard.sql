-- ============================================================
-- 019_login_conflict_guard.sql
-- Pre-OTP conflict checks and self-service registration deletion
-- ============================================================

-- 1. Pre-OTP conflict check function
-- Runs before sending OTP to prevent locked-in mistakes.
--
-- SECURITY NOTE: this must be callable by unauthenticated clients (anon),
-- since it runs before login. That means it's a limited information-disclosure
-- surface by design — anyone can probe an email address and learn whether it's
-- already registered as a store/service-provider/delivery-partner account. This
-- is an accepted tradeoff for the pilot (no sensitive data is exposed, just
-- account-type existence). Revisit with rate limiting or a reduced response if
-- this ever becomes a target.
CREATE OR REPLACE FUNCTION public.check_email_conflict(
    p_email TEXT,
    p_attempted_role TEXT
) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_user_id UUID;
    v_has_business BOOLEAN;
    v_has_delivery BOOLEAN;
BEGIN
    -- Case-insensitive lookup — emails can arrive with different casing across
    -- apps/attempts, and a mismatch here would silently defeat the whole check.
    SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = lower(p_email) LIMIT 1;

    IF v_user_id IS NULL THEN
        RETURN NULL; -- New email, no conflict possible
    END IF;

    SELECT EXISTS(
        SELECT 1 FROM public.stores WHERE owner_id = v_user_id
        UNION ALL
        SELECT 1 FROM public.service_providers WHERE user_id = v_user_id
    ) INTO v_has_business;

    SELECT EXISTS(
        SELECT 1 FROM public.delivery_partners WHERE user_id = v_user_id
    ) INTO v_has_delivery;

    IF p_attempted_role = 'delivery_partner' AND v_has_business THEN
        RETURN 'This email is already set up as a Store or Service Provider account. Continue as that, or use a different email?';
    END IF;

    IF (p_attempted_role = 'store_owner' OR p_attempted_role = 'service_provider') AND v_has_delivery THEN
        RETURN 'This email is already set up as a Delivery Partner account. Continue as that, or use a different email?';
    END IF;

    RETURN NULL;
END;
$$;

-- Required so LoginScreen can call this before the person is authenticated.
GRANT EXECUTE ON FUNCTION public.check_email_conflict TO anon, authenticated;

-- 2. Self-service deletion for pending registrations
CREATE OR REPLACE FUNCTION public.delete_pending_registration(
    p_entity_type TEXT
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_status TEXT;
    v_verified BOOLEAN;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF p_entity_type = 'store' THEN
        SELECT status::text INTO v_status FROM public.stores WHERE owner_id = v_user_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'No store registration found for this account';
        END IF;
        IF v_status = 'approved' THEN
            RAISE EXCEPTION 'Cannot delete an approved store — contact admin instead';
        END IF;
        DELETE FROM public.stores WHERE owner_id = v_user_id;

    ELSIF p_entity_type = 'service_provider' THEN
        SELECT status::text INTO v_status FROM public.service_providers WHERE user_id = v_user_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'No service provider registration found for this account';
        END IF;
        IF v_status = 'approved' THEN
            RAISE EXCEPTION 'Cannot delete an approved service provider — contact admin instead';
        END IF;
        DELETE FROM public.service_providers WHERE user_id = v_user_id;

    ELSIF p_entity_type = 'delivery_partner' THEN
        -- Check BOTH kyc_status and verified — verified is the field the rest
        -- of the app (AppNavigator) actually treats as "this partner is live."
        -- They're set together today by the admin approval action, but
        -- checking both here avoids silently drifting out of sync later.
        SELECT kyc_status::text, verified INTO v_status, v_verified
        FROM public.delivery_partners WHERE user_id = v_user_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'No delivery partner registration found for this account';
        END IF;
        IF v_status = 'approved' OR v_verified = true THEN
            RAISE EXCEPTION 'Cannot delete an approved delivery partner — contact admin instead';
        END IF;
        DELETE FROM public.delivery_partners WHERE user_id = v_user_id;

    ELSE
        RAISE EXCEPTION 'Invalid entity type';
    END IF;

    RETURN json_build_object('success', true, 'deleted', p_entity_type);
END;
$$;