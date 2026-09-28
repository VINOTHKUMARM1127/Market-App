-- ============================================================
-- 053_sync_missing_functions.sql
-- Backfills two functions that were never deployed to production,
-- so local migration history matches what's actually live.
-- Deployed directly to project tgsatlsjbxdvcgadaqgh on 2026-09-10.
--
-- Context: place_order (047), set_order_source (031), and
-- admin_mark_refunded (048) also had to be pushed live during this
-- fix, but those local files were already correct — no changes
-- needed there, they just hadn't been deployed.
--
-- NOT included here: the rest of 019_login_conflict_guard.sql
-- (check_email_conflict) and 021_location_tracking.sql (the
-- ALTER TABLE + update_delivery_location) — both already live,
-- and the local copy of update_delivery_location in 021 is stale
-- relative to what's actually live (live version takes a 3rd
-- param and uses current_lat/current_lng, not
-- current_latitude/current_longitude). Don't re-run that file
-- wholesale — see note below.
-- ============================================================

-- From 019_login_conflict_guard.sql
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

-- From 021_location_tracking.sql
CREATE OR REPLACE FUNCTION public.mark_stale_partners_offline()
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    UPDATE public.delivery_partners
    SET location_sharing_active = false
    WHERE location_sharing_active = true
      AND location_updated_at < (NOW() - INTERVAL '5 minutes');
END;
$$;
