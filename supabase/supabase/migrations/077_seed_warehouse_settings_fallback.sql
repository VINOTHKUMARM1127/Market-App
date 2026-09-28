-- ============================================================
-- 077_seed_warehouse_settings_fallback.sql
-- Seed fallback warehouse settings to ensure they exist for Owner Stock orders
-- ============================================================

-- Insert the fallback warehouse settings if they don't exist
INSERT INTO public.app_settings (key, value, description)
VALUES 
  ('warehouse_lat', 'null'::jsonb, 'Fallback pickup latitude for Owner Stock orders when the Admin Store has no pin'),
  ('warehouse_lng', 'null'::jsonb, 'Fallback pickup longitude for Owner Stock orders when the Admin Store has no pin'),
  ('warehouse_address', 'null'::jsonb, 'Fallback pickup address for Owner Stock orders when the Admin Store has no pin')
ON CONFLICT (key) DO NOTHING;

-- Log a notice if both the admin store pin and warehouse fallback are unset
DO $$
DECLARE
  v_admin_store_lat DOUBLE PRECISION;
  v_warehouse_lat JSONB;
BEGIN
  -- Get admin store lat
  SELECT lat INTO v_admin_store_lat FROM public.stores WHERE is_admin_store = true LIMIT 1;
  
  -- Get warehouse lat fallback
  SELECT value INTO v_warehouse_lat FROM public.app_settings WHERE key = 'warehouse_lat';
  
  IF v_admin_store_lat IS NULL AND (v_warehouse_lat IS NULL OR v_warehouse_lat = 'null'::jsonb) THEN
    RAISE NOTICE 'WARNING: Both the Admin Store pickup pin and the warehouse fallback coordinates are unset. Owner Stock orders will not be visible to self-serve delivery partners until one of these is configured.';
  END IF;
END;
$$;
