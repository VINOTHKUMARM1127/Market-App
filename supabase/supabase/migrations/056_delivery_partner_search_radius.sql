-- ============================================================
-- 056_delivery_partner_search_radius.sql
-- Add persisted search radius for delivery partners
-- ============================================================

-- 1. Add column to delivery_partners
ALTER TABLE public.delivery_partners 
  ADD COLUMN search_radius_km NUMERIC NOT NULL DEFAULT 10;

-- 2. Add a generous DB constraint (RPC will clamp dynamically based on app_settings)
ALTER TABLE public.delivery_partners
  ADD CONSTRAINT chk_delivery_partners_search_radius 
  CHECK (search_radius_km BETWEEN 1 AND 50);

-- 3. Create RPC to update the radius
CREATE OR REPLACE FUNCTION public.update_delivery_search_radius(p_radius_km NUMERIC)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_partner_id UUID;
    v_max_radius NUMERIC;
BEGIN
    -- Verify caller is an active delivery partner
    SELECT id INTO v_partner_id 
    FROM public.delivery_partners
    WHERE user_id = auth.uid() AND verified = true;

    IF v_partner_id IS NULL THEN
        RAISE EXCEPTION 'Caller is not a verified delivery partner';
    END IF;

    -- Fetch dynamic max radius from app settings, default to 25 if not set
    SELECT COALESCE(
        (value#>>'{}')::NUMERIC, 
        25
    ) INTO v_max_radius 
    FROM public.app_settings 
    WHERE key = 'max_delivery_radius_km';

    IF v_max_radius IS NULL THEN
        v_max_radius := 25;
    END IF;

    -- Update with clamped value
    UPDATE public.delivery_partners 
    SET search_radius_km = LEAST(GREATEST(p_radius_km, 1), v_max_radius)
    WHERE id = v_partner_id;
END;
$$;

-- Secure the RPC
REVOKE EXECUTE ON FUNCTION public.update_delivery_search_radius(NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_delivery_search_radius(NUMERIC) TO authenticated;
