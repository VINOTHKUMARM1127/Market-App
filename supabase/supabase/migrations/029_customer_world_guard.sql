-- ============================================================
-- 029_customer_world_guard.sql
-- Close the customer-side gap in the world-guard system:
--   1. Block address creation for business-world accounts (trigger)
--   2. Add 'customer' branch to check_email_conflict()
--   3. Strengthen register_as_store/service_provider to also check addresses
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- 1. Trigger: block address creation for business-world accounts
-- ────────────────────────────────────────────────────────────
-- This is the hard enforcement layer. addresses gets inserted from
-- AddAddressScreen.js — a table-level trigger covers it without touching
-- any of that working code.

CREATE OR REPLACE FUNCTION public.enforce_customer_world_on_address()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_has_business BOOLEAN;
BEGIN
  SELECT EXISTS(
    SELECT 1 FROM public.stores WHERE owner_id = NEW.user_id
    UNION ALL
    SELECT 1 FROM public.service_providers WHERE user_id = NEW.user_id
  ) INTO v_has_business;

  IF v_has_business THEN
    INSERT INTO public.world_conflict_attempts (user_id, attempted_world)
    VALUES (NEW.user_id, 'customer');

    RAISE EXCEPTION 'WORLD_CONFLICT: This email is already registered as a Store or Service Provider account. Please use a different email to shop as a customer.';
  END IF;

  RETURN NEW;
END;
$$;

-- Drop if it already exists (idempotent re-runs)
DROP TRIGGER IF EXISTS on_address_insert_check_world ON public.addresses;

CREATE TRIGGER on_address_insert_check_world
  BEFORE INSERT ON public.addresses
  FOR EACH ROW EXECUTE FUNCTION public.enforce_customer_world_on_address();


-- ────────────────────────────────────────────────────────────
-- 2. Extend check_email_conflict() — add the missing 'customer' branch
--    and make the business-side branch also check addresses
-- ────────────────────────────────────────────────────────────
-- CREATE OR REPLACE on the existing function from 019_login_conflict_guard.sql.
-- Two changes:
--   a) New 'customer' branch
--   b) Existing business-side branch now checks addresses too (closes gap #5)

CREATE OR REPLACE FUNCTION public.check_email_conflict(
    p_email TEXT,
    p_attempted_role TEXT
) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_user_id UUID;
    v_has_business BOOLEAN;
    v_has_consumer BOOLEAN;
BEGIN
    SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = lower(p_email) LIMIT 1;

    IF v_user_id IS NULL THEN
        RETURN NULL; -- New email, no conflict possible
    END IF;

    SELECT EXISTS(
        SELECT 1 FROM public.stores WHERE owner_id = v_user_id
        UNION ALL
        SELECT 1 FROM public.service_providers WHERE user_id = v_user_id
    ) INTO v_has_business;

    -- "Consumer" now covers delivery partners AND customers who have already
    -- saved an address (the commitment point). A bare account with no address
    -- and no delivery_partners row does not count — signup alone must not
    -- block a later provider registration.
    SELECT EXISTS(
        SELECT 1 FROM public.delivery_partners WHERE user_id = v_user_id
        UNION ALL
        SELECT 1 FROM public.addresses WHERE user_id = v_user_id
    ) INTO v_has_consumer;

    IF p_attempted_role = 'delivery_partner' AND v_has_business THEN
        RETURN 'This email is already set up as a Store or Service Provider account. Continue as that, or use a different email?';
    END IF;

    IF (p_attempted_role = 'store_owner' OR p_attempted_role = 'service_provider') AND v_has_consumer THEN
        RETURN 'This email is already set up as a Customer or Delivery Partner account. Continue as that, or use a different email?';
    END IF;

    IF p_attempted_role = 'customer' AND v_has_business THEN
        RETURN 'This email is registered as a Store or Service Provider account and can''t be used to shop as a customer. Please use a different email.';
    END IF;

    RETURN NULL;
END;
$$;

-- Grant is on the function signature and survives CREATE OR REPLACE, but
-- re-issuing it is harmless and keeps this migration self-contained.
GRANT EXECUTE ON FUNCTION public.check_email_conflict TO anon, authenticated;


-- ────────────────────────────────────────────────────────────
-- 3. Close the business-side gap — register_as_store() / register_as_service_provider()
--    now also check addresses, not just delivery_partners
-- ────────────────────────────────────────────────────────────
-- register_as_delivery_partner() is deliberately NOT touched — it already
-- checks stores/service_providers correctly and doesn't need to check
-- addresses, since customer + delivery sharing an email is intended.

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
    v_has_consumer BOOLEAN;
    v_store_id UUID;
BEGIN
    SELECT EXISTS(
        SELECT 1 FROM public.delivery_partners WHERE user_id = v_user_id
        UNION ALL
        SELECT 1 FROM public.addresses WHERE user_id = v_user_id
    ) INTO v_has_consumer;

    IF v_has_consumer THEN
        INSERT INTO public.world_conflict_attempts (user_id, attempted_world)
        VALUES (v_user_id, 'store_owner');

        RAISE EXCEPTION 'WORLD_CONFLICT: This email is already registered as a Customer or Delivery Partner account. Please use a different email to register a store or service.';
    END IF;

    INSERT INTO public.stores (name, section_id, owner_id, address, owner_phone, owner_email, lat, lng, status)
    VALUES (p_name, p_section_id, v_user_id, p_address, p_owner_phone, p_owner_email, p_lat, p_lng, 'pending')
    RETURNING id INTO v_store_id;

    RETURN json_build_object('success', true, 'store_id', v_store_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.register_as_service_provider(
    p_name TEXT,
    p_phone TEXT
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_has_consumer BOOLEAN;
    v_provider_id UUID;
BEGIN
    SELECT EXISTS(
        SELECT 1 FROM public.delivery_partners WHERE user_id = v_user_id
        UNION ALL
        SELECT 1 FROM public.addresses WHERE user_id = v_user_id
    ) INTO v_has_consumer;

    IF v_has_consumer THEN
        INSERT INTO public.world_conflict_attempts (user_id, attempted_world)
        VALUES (v_user_id, 'service_provider');

        RAISE EXCEPTION 'WORLD_CONFLICT: This email is already registered as a Customer or Delivery Partner account. Please use a different email to register a store or service.';
    END IF;

    INSERT INTO public.service_providers (name, user_id, phone, status)
    VALUES (p_name, v_user_id, p_phone, 'pending')
    RETURNING id INTO v_provider_id;

    RETURN json_build_object('success', true, 'provider_id', v_provider_id);
END;
$$;
