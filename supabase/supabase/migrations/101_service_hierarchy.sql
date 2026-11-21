-- 101_service_hierarchy.sql
-- Set up 5 L2 categories under Services: Repair, Cleaning, Beauty Services, Home Services, Professional Services
-- Create L3 subcategories under each L2.
-- Repoint existing service_requests to matching new L3 subcategories.
-- All items tagged item_type = 'service'.
-- Fully idempotent.

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.mk_svc_cat(
  p_section UUID,
  p_parent UUID,
  p_name TEXT,
  p_sort INT
) RETURNS UUID
LANGUAGE plpgsql AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT id INTO v_id
  FROM public.categories
  WHERE section_id = p_section
    AND parent_id IS NOT DISTINCT FROM p_parent
    AND LOWER(BTRIM(name)) = LOWER(BTRIM(p_name))
  LIMIT 1;

  IF v_id IS NULL THEN
    INSERT INTO public.categories(name, section_id, parent_id, sort_order, is_active, item_type)
    VALUES (BTRIM(p_name), p_section, p_parent, p_sort, true, 'service'::public.catalog_item_type)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.categories
    SET sort_order = p_sort,
        name = BTRIM(p_name),
        is_active = true,
        item_type = 'service'::public.catalog_item_type
    WHERE id = v_id;
  END IF;

  RETURN v_id;
END;
$$;

DO $$
DECLARE
  v_svc_sec UUID := 'c0ac15a0-4939-4972-8438-0fa7fe7c92d0';
  v_l2 UUID;
  v_electrician UUID;
  v_plumber UUID;
  v_carpenter UUID;
  v_ac_repair UUID;
  v_appliance_repair UUID;
  v_tv_repair UUID;
  v_deep_cleaning UUID;
  v_bath_cleaning UUID;
  v_kitchen_cleaning UUID;
  v_sofa_cleaning UUID;
  v_pest_control UUID;
  v_painting UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.sections WHERE id = v_svc_sec) THEN
    SELECT id INTO v_svc_sec FROM public.sections WHERE name = 'Services' LIMIT 1;
  END IF;

  -- 1. Repair (L2)
  v_l2 := pg_temp.mk_svc_cat(v_svc_sec, NULL, 'Repair', 10);
  v_electrician      := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Electrician', 10);
  v_plumber          := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Plumber', 20);
  v_carpenter        := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Carpenter', 30);
  v_ac_repair        := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'AC Repair', 40);
  v_appliance_repair := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Appliance Repair', 50);
  v_tv_repair        := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'TV Repair', 60);

  -- 2. Cleaning (L2)
  v_l2 := pg_temp.mk_svc_cat(v_svc_sec, NULL, 'Cleaning', 20);
  v_deep_cleaning    := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Home Deep Cleaning', 10);
  v_kitchen_cleaning := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Kitchen Cleaning', 20);
  v_bath_cleaning    := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Bathroom Cleaning', 30);
  v_sofa_cleaning    := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Sofa & Carpet Cleaning', 40);
  v_pest_control     := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Pest Control', 50);

  -- 3. Beauty Services (L2)
  v_l2 := pg_temp.mk_svc_cat(v_svc_sec, NULL, 'Beauty Services', 30);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Haircut & Styling', 10);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Facials & Skincare', 20);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Bridal & Makeup', 30);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Spa & Massage', 40);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Manicure & Pedicure', 50);

  -- 4. Home Services (L2)
  v_l2 := pg_temp.mk_svc_cat(v_svc_sec, NULL, 'Home Services', 40);
  v_painting := pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Painting', 10);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Carpentry & Woodwork', 20);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Packaged Moving', 30);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Water Tank Cleaning', 40);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'CCTV Installation', 50);

  -- 5. Professional Services (L2)
  v_l2 := pg_temp.mk_svc_cat(v_svc_sec, NULL, 'Professional Services', 50);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Legal & Documentation', 10);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Accounting & Tax', 20);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Photography', 30);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Event Planning', 40);
  PERFORM pg_temp.mk_svc_cat(v_svc_sec, v_l2, 'Computer Service', 50);

  -- Repoint legacy service_requests if they were pointing to old parent categories or older IDs
  UPDATE public.service_requests sr
  SET category_id = v_electrician
  FROM public.categories c
  WHERE sr.category_id = c.id AND (LOWER(c.name) LIKE '%electric%' OR c.name = 'Home Repairs');

  UPDATE public.service_requests sr
  SET category_id = v_plumber
  FROM public.categories c
  WHERE sr.category_id = c.id AND LOWER(c.name) LIKE '%plumb%';

  UPDATE public.service_requests sr
  SET category_id = v_ac_repair
  FROM public.categories c
  WHERE sr.category_id = c.id AND (LOWER(c.name) LIKE '%ac repair%' OR c.name = 'Appliance Servicing');

  UPDATE public.service_requests sr
  SET category_id = v_deep_cleaning
  FROM public.categories c
  WHERE sr.category_id = c.id AND (LOWER(c.name) LIKE '%deep clean%' OR c.name = 'Cleaning Services');

  UPDATE public.service_requests sr
  SET category_id = v_painting
  FROM public.categories c
  WHERE sr.category_id = c.id AND LOWER(c.name) LIKE '%paint%';

  -- Safety: Ensure any service_requests attached to an L2 category are pushed to a child L3
  UPDATE public.service_requests sr
  SET category_id = (
    SELECT l3.id FROM public.categories l3
    WHERE l3.parent_id = sr.category_id AND l3.is_active = true
    ORDER BY l3.sort_order ASC LIMIT 1
  )
  WHERE EXISTS (
    SELECT 1 FROM public.categories c WHERE c.id = sr.category_id AND c.parent_id IS NULL
  )
  AND (
    SELECT l3.id FROM public.categories l3
    WHERE l3.parent_id = sr.category_id AND l3.is_active = true
    LIMIT 1
  ) IS NOT NULL;

END;
$$;

COMMIT;
