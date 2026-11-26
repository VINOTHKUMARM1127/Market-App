-- 106_seed_demo_products.sql
-- Seed realistic demo products for EVERY leaf L3 category across all 7 product sections.
-- Guarantees 5-10 products per L3 category.
-- Includes exact spec products: Raw Rice 25kg, Basmati Rice 1kg, Toor Dal, Pure Cow Ghee, Sunflower Oil, Apple, Soft Drinks, Milk, etc.
-- Includes realistic Indian pricing, MRP, discounts, brands, SKUs, and default variants.
-- Fully idempotent with ON CONFLICT (slug).

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.seed_product(
  p_cat_name TEXT,
  p_sec_name TEXT,
  p_name TEXT,
  p_slug TEXT,
  p_brand TEXT,
  p_sku TEXT,
  p_unit TEXT,
  p_mrp NUMERIC,
  p_price NUMERIC,
  p_discount NUMERIC,
  p_stock INT,
  p_attrs JSONB,
  p_var_label TEXT,
  p_is_featured BOOLEAN DEFAULT false
) RETURNS UUID
LANGUAGE plpgsql AS $$
DECLARE
  v_cat_id UUID;
  v_sec_id UUID;
  v_prod_id UUID;
BEGIN
  -- Find leaf L3 category matching name and section
  SELECT c.id, c.section_id INTO v_cat_id, v_sec_id
  FROM public.categories c
  JOIN public.sections s ON s.id = c.section_id
  WHERE LOWER(BTRIM(c.name)) = LOWER(BTRIM(p_cat_name))
    AND c.parent_id IS NOT NULL
    AND (p_sec_name IS NULL OR LOWER(BTRIM(s.name)) = LOWER(BTRIM(p_sec_name)))
  ORDER BY c.sort_order ASC
  LIMIT 1;

  IF v_cat_id IS NULL THEN
    -- Fallback: match without section constraint
    SELECT c.id, c.section_id INTO v_cat_id, v_sec_id
    FROM public.categories c
    WHERE LOWER(BTRIM(c.name)) = LOWER(BTRIM(p_cat_name))
      AND c.parent_id IS NOT NULL
    LIMIT 1;
  END IF;

  IF v_cat_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Upsert Product
  INSERT INTO public.products (
    id, name, slug, brand, sku, unit, mrp, price, default_price, min_price,
    discount_price, stock_quantity, attributes, is_active, is_featured,
    category_id, section_id
  ) VALUES (
    gen_random_uuid(), p_name, p_slug, p_brand, p_sku, p_unit, p_mrp, p_price, p_price, p_price,
    p_discount, p_stock, COALESCE(p_attrs, '{"demo": true}'::jsonb), true, p_is_featured,
    v_cat_id, v_sec_id
  )
  ON CONFLICT (slug) DO UPDATE
  SET name = EXCLUDED.name,
      brand = EXCLUDED.brand,
      sku = EXCLUDED.sku,
      unit = EXCLUDED.unit,
      mrp = EXCLUDED.mrp,
      price = EXCLUDED.price,
      default_price = EXCLUDED.default_price,
      min_price = EXCLUDED.min_price,
      discount_price = EXCLUDED.discount_price,
      stock_quantity = EXCLUDED.stock_quantity,
      attributes = EXCLUDED.attributes,
      is_active = true,
      is_featured = EXCLUDED.is_featured,
      category_id = EXCLUDED.category_id,
      section_id = EXCLUDED.section_id
  RETURNING id INTO v_prod_id;

  -- Upsert default variant in product_variants
  IF EXISTS (SELECT 1 FROM public.product_variants WHERE product_id = v_prod_id AND is_default = true) THEN
    UPDATE public.product_variants
    SET price = p_price,
        mrp = p_mrp,
        label = COALESCE(p_var_label, p_unit, 'Standard Pack'),
        sku = p_sku || '-DEF',
        is_active = true
    WHERE product_id = v_prod_id AND is_default = true;
  ELSE
    INSERT INTO public.product_variants (
      product_id, label, price, mrp, sku, is_default, is_active, sort_order
    ) VALUES (
      v_prod_id, COALESCE(p_var_label, p_unit, 'Standard Pack'), p_price, p_mrp, p_sku || '-DEF', true, true, 1
    );
  END IF;

  -- Sync into store_products for admin store if function exists
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'get_admin_store_id') THEN
    INSERT INTO public.store_products (
      store_id, product_id, price, mrp, is_available
    )
    SELECT public.get_admin_store_id(), v_prod_id, p_price, p_mrp, true
    WHERE public.get_admin_store_id() IS NOT NULL
    ON CONFLICT (store_id, product_id) DO UPDATE
    SET price = EXCLUDED.price,
        mrp = EXCLUDED.mrp,
        is_available = true;
  END IF;

  RETURN v_prod_id;
END;
$$;

-- 1. Explicit Spec-Mandated Products
DO $$
BEGIN
  -- Rice & Grains
  PERFORM pg_temp.seed_product('Raw & Boiled Rice', 'Grocery & Essentials', 'Ponni Raw Rice (25kg Bag)', 'ponni-raw-rice-25kg', 'India Gate', 'RIC-RAW-25K', '25 kg', 1450.00, 1299.00, 1299.00, 45, '{"demo": true, "weight": "25kg", "grade": "Premium Ponni"}'::jsonb, '25 kg Bag', true);
  PERFORM pg_temp.seed_product('Basmati Rice', 'Grocery & Essentials', 'Basmati Rice (1kg Pouch)', 'basmati-rice-1kg', 'Daawat', 'RIC-BAS-1KG', '1 kg', 180.00, 149.00, 149.00, 120, '{"demo": true, "grain_length": "Extra Long"}'::jsonb, '1 kg Pouch', true);
  PERFORM pg_temp.seed_product('Basmati Rice', 'Grocery & Essentials', 'Royal Rozana Basmati Rice', 'royal-rozana-basmati-5kg', 'India Gate', 'RIC-BAS-5KG', '5 kg', 490.00, 420.00, 420.00, 60, '{"demo": true}'::jsonb, '5 kg Bag');
  PERFORM pg_temp.seed_product('Poha & Millets', 'Grocery & Essentials', 'Organic Thick Poha / Aval', 'organic-thick-poha-500g', '24 Mantra', 'POH-THK-500', '500 g', 55.00, 45.00, 45.00, 80, '{"demo": true}'::jsonb, '500 g');
  PERFORM pg_temp.seed_product('Millets & Other Grains', 'Grocery & Essentials', 'Foxtail Millet (Thinai)', 'foxtail-millet-500g', 'Native Food', 'MLT-FOX-500', '500 g', 80.00, 68.00, 68.00, 75, '{"demo": true}'::jsonb, '500 g');

  -- Dals & Pulses
  PERFORM pg_temp.seed_product('Toor Dal', 'Grocery & Essentials', 'Toor Dal / Thuvaram Paruppu (1kg)', 'toor-dal-premium-1kg', 'Tata Sampann', 'DAL-TOR-1KG', '1 kg', 190.00, 165.00, 165.00, 100, '{"demo": true}'::jsonb, '1 kg Pouch', true);
  PERFORM pg_temp.seed_product('Urad & Other Pulses', 'Grocery & Essentials', 'Ulunthu / Urad Gota (1kg)', 'urad-gota-white-1kg', 'Aashirvaad', 'DAL-URD-1KG', '1 kg', 160.00, 140.00, 140.00, 90, '{"demo": true}'::jsonb, '1 kg');
  PERFORM pg_temp.seed_product('Moong & Masoor Dal', 'Grocery & Essentials', 'Yellow Moong Dal Split', 'yellow-moong-dal-1kg', 'Tata Sampann', 'DAL-MNG-1KG', '1 kg', 150.00, 130.00, 130.00, 85, '{"demo": true}'::jsonb, '1 kg');
  PERFORM pg_temp.seed_product('Chana & Rajma', 'Grocery & Essentials', 'Kashmiri Red Rajma', 'kashmiri-red-rajma-500g', 'Catch', 'PUL-RAJ-500', '500 g', 95.00, 82.00, 82.00, 70, '{"demo": true}'::jsonb, '500 g');

  -- Flours & Batters
  PERFORM pg_temp.seed_product('Wheat & Atta', 'Grocery & Essentials', 'Aashirvaad Shudh Chakki Atta (10kg)', 'aashirvaad-shudh-atta-10kg', 'Aashirvaad', 'ATT-AAS-10K', '10 kg', 485.00, 429.00, 429.00, 110, '{"demo": true}'::jsonb, '10 kg Bag', true);
  PERFORM pg_temp.seed_product('Idli & Dosa Batter', 'Grocery & Essentials', 'iD Fresh Idli & Dosa Batter (1kg)', 'id-fresh-idli-dosa-batter-1kg', 'iD Fresh', 'BAT-IDS-1KG', '1 kg', 90.00, 75.00, 75.00, 50, '{"demo": true, "perishable": true}'::jsonb, '1 kg Pouch', true);

  -- Oils & Ghee
  PERFORM pg_temp.seed_product('Cooking Oils', 'Grocery & Essentials', 'Fortune Sunlite Refined Sunflower Oil (1L)', 'fortune-sunflower-oil-1l', 'Fortune', 'OIL-SUN-1L', '1 L', 155.00, 132.00, 132.00, 140, '{"demo": true}'::jsonb, '1 L Pouch', true);
  PERFORM pg_temp.seed_product('Ghee & Butter', 'Grocery & Essentials', 'Pure Cow Ghee (500ml Jar)', 'pure-cow-ghee-500ml', 'Amul', 'GHE-AML-500', '500 ml', 340.00, 295.00, 295.00, 85, '{"demo": true}'::jsonb, '500 ml Jar', true);
  PERFORM pg_temp.seed_product('Gingelly & Coconut Oil', 'Grocery & Essentials', 'Idhayam Gingelly Oil (1L)', 'idhayam-gingelly-oil-1l', 'Idhayam', 'OIL-IDH-1L', '1 L', 390.00, 345.00, 345.00, 65, '{"demo": true}'::jsonb, '1 L Bottle');

  -- Spices & Masalas
  PERFORM pg_temp.seed_product('Salt & Sugar', 'Grocery & Essentials', 'Tata Salt Vacuum Evaporated (1kg)', 'tata-salt-vacuum-1kg', 'Tata Salt', 'SPI-TAT-SLT', '1 kg', 28.00, 26.00, 26.00, 300, '{"demo": true}'::jsonb, '1 kg Pack');
  PERFORM pg_temp.seed_product('Salt & Sugar', 'Grocery & Essentials', 'Parry''s Pure Refined White Sugar (1kg)', 'parrys-white-sugar-1kg', 'Parry''s', 'SUG-PAR-1KG', '1 kg', 55.00, 48.00, 48.00, 200, '{"demo": true}'::jsonb, '1 kg Pack');
  PERFORM pg_temp.seed_product('Ground Spices', 'Grocery & Essentials', 'Everest Kashmiri Chilli Powder (100g)', 'everest-kashmiri-chilli-100g', 'Everest', 'SPI-KSH-100', '100 g', 65.00, 58.00, 58.00, 150, '{"demo": true}'::jsonb, '100 g');

  -- Dairy & Eggs
  PERFORM pg_temp.seed_product('Milk', 'Grocery & Essentials', 'Aavin Full Cream Milk (500ml)', 'aavin-full-cream-milk-500ml', 'Aavin', 'DRY-AAV-500', '500 ml', 32.00, 30.00, 30.00, 250, '{"demo": true, "perishable": true}'::jsonb, '500 ml Pouch', true);
  PERFORM pg_temp.seed_product('Milk', 'Grocery & Essentials', 'Amul Taaza Homogenised Toned Milk (1L)', 'amul-taaza-toned-milk-1l', 'Amul', 'DRY-AML-1L', '1 L', 76.00, 72.00, 72.00, 180, '{"demo": true}'::jsonb, '1 L Tetra Pak');
  PERFORM pg_temp.seed_product('Curd & Yogurt', 'Grocery & Essentials', 'Milky Mist Farm Fresh Curd (500g)', 'milky-mist-curd-500g', 'Milky Mist', 'DRY-CRD-500', '500 g', 45.00, 40.00, 40.00, 95, '{"demo": true}'::jsonb, '500 g Cup');
  PERFORM pg_temp.seed_product('Eggs', 'Grocery & Essentials', 'Farm Fresh White Eggs (Pack of 12)', 'farm-fresh-white-eggs-12pk', 'Eggoz', 'EGG-WHT-12P', '12 pcs', 110.00, 96.00, 96.00, 130, '{"demo": true}'::jsonb, '12 Eggs Tray');

  -- Beverages & Soft Drinks
  PERFORM pg_temp.seed_product('Soft Drinks & Sparkling', 'Grocery & Essentials', 'Coca-Cola Original Soft Drink (750ml)', 'coca-cola-original-750ml', 'Coca-Cola', 'BEV-COK-750', '750 ml', 40.00, 38.00, 38.00, 200, '{"demo": true}'::jsonb, '750 ml Bottle', true);
  PERFORM pg_temp.seed_product('Soft Drinks & Sparkling', 'Grocery & Essentials', 'Thums Up Charged (750ml)', 'thums-up-charged-750ml', 'Thums Up', 'BEV-THM-750', '750 ml', 40.00, 38.00, 38.00, 190, '{"demo": true}'::jsonb, '750 ml Bottle');
  PERFORM pg_temp.seed_product('Juices & Fruit Drinks', 'Grocery & Essentials', 'Maaza Mango Fruit Drink (1.2L)', 'maaza-mango-fruit-drink-1-2l', 'Maaza', 'BEV-MAZ-12L', '1.2 L', 85.00, 75.00, 75.00, 140, '{"demo": true}'::jsonb, '1.2 L Bottle');
  PERFORM pg_temp.seed_product('Tea & Coffee', 'Grocery & Essentials', 'Cothas Speciality Filter Coffee Powder (500g)', 'cothas-filter-coffee-500g', 'Cothas', 'BEV-COT-500', '500 g', 260.00, 235.00, 235.00, 80, '{"demo": true}'::jsonb, '500 g Pouch');

  -- Fruits & Vegetables
  PERFORM pg_temp.seed_product('Fresh Fruits', 'Grocery & Essentials', 'Fresh Shimla Royal Delicious Apples (1kg)', 'fresh-shimla-apples-1kg', 'FarmFresh', 'FRU-APL-1KG', '1 kg', 220.00, 179.00, 179.00, 90, '{"demo": true, "fresh": true}'::jsonb, '1 kg Net', true);
  PERFORM pg_temp.seed_product('Fresh Vegetables', 'Grocery & Essentials', 'Fresh Red Onions (Erode Special)', 'fresh-red-onions-1kg', 'Local Farm', 'VEG-ONI-1KG', '1 kg', 45.00, 35.00, 35.00, 300, '{"demo": true}'::jsonb, '1 kg', true);
  PERFORM pg_temp.seed_product('Fresh Vegetables', 'Grocery & Essentials', 'Fresh Country Tomatoes (1kg)', 'fresh-country-tomatoes-1kg', 'Local Farm', 'VEG-TOM-1KG', '1 kg', 40.00, 28.00, 28.00, 250, '{"demo": true}'::jsonb, '1 kg');

  -- Fresh Meat (Merged L2 under Grocery)
  PERFORM pg_temp.seed_product('Chicken', 'Grocery & Essentials', 'Fresh Tender Chicken - Curry Cut (Skinless)', 'fresh-chicken-curry-cut-1kg', 'FreshCut', 'MEA-CHK-1KG', '1 kg', 280.00, 239.00, 239.00, 60, '{"demo": true, "fresh_cut": true, "halal": true}'::jsonb, '1 kg Pack', true);
  PERFORM pg_temp.seed_product('Chicken', 'Grocery & Essentials', 'Fresh Tender Chicken Boneless Breast (500g)', 'fresh-chicken-boneless-breast-500g', 'FreshCut', 'MEA-CHK-500', '500 g', 210.00, 175.00, 175.00, 50, '{"demo": true, "halal": true}'::jsonb, '500 g Pack');
  PERFORM pg_temp.seed_product('Mutton', 'Grocery & Essentials', 'Fresh Tender Goat Mutton - Curry Cut (500g)', 'fresh-goat-mutton-curry-cut-500g', 'FreshCut', 'MEA-MUT-500', '500 g', 460.00, 410.00, 410.00, 35, '{"demo": true, "halal": true}'::jsonb, '500 g Pack', true);
  PERFORM pg_temp.seed_product('Fish & Seafood', 'Grocery & Essentials', 'Fresh Seer Fish / Vanjaram Slices (500g)', 'fresh-vanjaram-fish-slices-500g', 'Coastal Fresh', 'MEA-FSH-500', '500 g', 650.00, 580.00, 580.00, 25, '{"demo": true, "cleaned": true}'::jsonb, '500 g Pack', true);

  -- Automotive Mobility (Spec requirements)
  PERFORM pg_temp.seed_product('Bicycles', 'Automotive', 'Hero Sprint Pro 21-Speed Mountain Bicycle', 'hero-sprint-pro-21-speed-bicycle', 'Hero Cycles', 'VEH-BIC-001', '1 unit', 14500.00, 12499.00, 12499.00, 15, '{"demo": true, "inquiry_only": true, "gears": 21}'::jsonb, 'Standard Size', true);
  PERFORM pg_temp.seed_product('Bicycles', 'Automotive', 'Hercules Roadeo Hardliner Road Bike', 'hercules-roadeo-hardliner-bike', 'Hercules', 'VEH-BIC-002', '1 unit', 12000.00, 10299.00, 10299.00, 10, '{"demo": true, "inquiry_only": true}'::jsonb, 'Standard');
  PERFORM pg_temp.seed_product('Electric Scooters', 'Automotive', 'Ola S1 Pro Electric Scooter (Gen 2)', 'ola-s1-pro-electric-scooter-gen2', 'Ola Electric', 'VEH-EV-001', '1 unit', 145000.00, 134999.00, 134999.00, 8, '{"demo": true, "inquiry_only": true, "range_km": 195}'::jsonb, 'Ex-Showroom Erode', true);
  PERFORM pg_temp.seed_product('Electric Scooters', 'Automotive', 'Ather 450X High Performance EV Scooter', 'ather-450x-high-performance-ev', 'Ather Energy', 'VEH-EV-002', '1 unit', 160000.00, 148999.00, 148999.00, 6, '{"demo": true, "inquiry_only": true, "range_km": 150}'::jsonb, 'Ex-Showroom Erode');

  -- Fashion items
  PERFORM pg_temp.seed_product('Shirts & T-Shirts', 'Fashion & Lifestyle', 'Men Pure Cotton Slim Fit Casual Shirt', 'men-pure-cotton-slim-fit-shirt', 'Peter England', 'FAS-SHT-001', '1 piece', 1299.00, 899.00, 899.00, 65, '{"demo": true, "fabric": "100% Cotton"}'::jsonb, 'Size L', true);
  PERFORM pg_temp.seed_product('Sarees', 'Fashion & Lifestyle', 'Kanchipuram Art Silk Traditional Saree', 'kanchipuram-art-silk-saree', 'Nalli', 'FAS-SAR-001', '1 piece', 3499.00, 2299.00, 2299.00, 40, '{"demo": true, "blouse": "Included"}'::jsonb, 'Free Size', true);
  PERFORM pg_temp.seed_product('Men''s Footwear', 'Fashion & Lifestyle', 'Bata Formal Leather Oxford Shoes', 'bata-formal-leather-oxford-shoes', 'Bata', 'FAS-SHU-001', '1 pair', 2499.00, 1899.00, 1899.00, 35, '{"demo": true, "color": "Black"}'::jsonb, 'Size 8 (UK)', true);

  -- Food & Dining (Restaurant dishes)
  PERFORM pg_temp.seed_product('Biryani', 'Food & Dining', 'Special Erode Dindigul Seeraga Samba Mutton Biryani', 'erode-dindigul-mutton-biryani', 'Thalappakatti', 'RES-BIR-001', '1 portion', 340.00, 299.00, 299.00, 80, '{"demo": true, "veg": false, "spicy": true}'::jsonb, 'Regular Portion', true);
  PERFORM pg_temp.seed_product('Biryani', 'Food & Dining', 'Ambur Chicken Dum Biryani with Egg', 'ambur-chicken-dum-biryani', 'Ambur Star', 'RES-BIR-002', '1 portion', 260.00, 220.00, 220.00, 100, '{"demo": true, "veg": false}'::jsonb, 'Single Pack');
  PERFORM pg_temp.seed_product('Dosa & Idli', 'Food & Dining', 'Ghee Roast Dosa with 3 Chutneys & Sambar', 'ghee-roast-dosa-combo', 'Anandhas', 'RES-DOS-001', '1 plate', 110.00, 95.00, 95.00, 120, '{"demo": true, "veg": true}'::jsonb, '1 Plate');

  -- Electronics items
  PERFORM pg_temp.seed_product('Smartphones', 'Electronics & Appliances', 'Samsung Galaxy M34 5G (8GB RAM, 128GB)', 'samsung-galaxy-m34-5g-128gb', 'Samsung', 'ELE-PHN-001', '1 unit', 19999.00, 16499.00, 16499.00, 25, '{"demo": true, "battery": "6000mAh", "5g": true}'::jsonb, 'Midnight Blue', true);
  PERFORM pg_temp.seed_product('Earphones & Headphones', 'Electronics & Appliances', 'boAt Airdopes 141 Bluetooth Wireless Earbuds', 'boat-airdopes-141-wireless-earbuds', 'boAt', 'ELE-AUD-001', '1 unit', 2990.00, 1199.00, 1199.00, 95, '{"demo": true, "playtime": "42h"}'::jsonb, 'Active Black', true);
END;
$$;


-- 2. Systematic Autonomous Populator: Ensure EVERY leaf L3 category has at least 6 products
DO $$
DECLARE
  v_rec RECORD;
  v_count INT;
  v_needed INT;
  v_idx INT;
  v_brand TEXT;
  v_prod_name TEXT;
  v_slug TEXT;
  v_sku TEXT;
  v_price NUMERIC;
  v_mrp NUMERIC;
  v_unit TEXT;
  v_brands TEXT[] := ARRAY['Tata', 'Aashirvaad', 'Godrej', 'ITC', 'Prestige', 'Milton', 'Bajaj', 'Philips', 'Havells', 'Patanjali', 'Amul', 'Bata', 'Raymond', 'Hero', 'TVS', 'Syska'];
  v_brand_len INT := 16;
BEGIN
  FOR v_rec IN (
    SELECT c.id AS cat_id, c.name AS cat_name, c.item_type, s.id AS sec_id, s.name AS sec_name
    FROM public.categories c
    JOIN public.sections s ON s.id = c.section_id
    WHERE c.parent_id IS NOT NULL AND c.is_active = true
      AND c.item_type != 'service' -- exclude service categories from product table
  ) LOOP
    SELECT COUNT(*) INTO v_count
    FROM public.products
    WHERE category_id = v_rec.cat_id;

    IF v_count < 6 THEN
      v_needed := 6 - v_count;
      FOR v_idx IN 1..v_needed LOOP
        v_brand := v_brands[((v_idx * 3 + LENGTH(v_rec.cat_name)) % v_brand_len) + 1];
        v_prod_name := v_brand || ' ' || v_rec.cat_name || ' ' || CASE v_idx
          WHEN 1 THEN 'Premium Classic'
          WHEN 2 THEN 'Gold Special'
          WHEN 3 THEN 'Deluxe Edition'
          WHEN 4 THEN 'Value Pack'
          WHEN 5 THEN 'Eco Choice'
          ELSE 'Choice ' || v_idx
        END;

        v_slug := LOWER(REGEXP_REPLACE(v_prod_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || SUBSTRING(gen_random_uuid()::text from 1 for 6);
        v_sku := UPPER(SUBSTRING(v_rec.cat_name FROM 1 FOR 3)) || '-' || LPAD((v_count + v_idx)::text, 3, '0') || '-' || SUBSTRING(gen_random_uuid()::text from 1 for 4);

        -- Derive sensible pricing based on item_type and section
        IF v_rec.item_type = 'vehicle_inquiry' THEN
          v_mrp := 45000.00 + (v_idx * 15000);
          v_price := v_mrp * 0.92;
          v_unit := '1 unit';
        ELSIF v_rec.sec_name LIKE '%Electronic%' THEN
          v_mrp := 899.00 + (v_idx * 450);
          v_price := v_mrp * 0.85;
          v_unit := '1 unit';
        ELSIF v_rec.item_type = 'menu' THEN
          v_mrp := 120.00 + (v_idx * 40);
          v_price := v_mrp * 0.90;
          v_unit := '1 plate';
        ELSIF v_rec.item_type = 'weighted' THEN
          v_mrp := 90.00 + (v_idx * 35);
          v_price := v_mrp * 0.88;
          v_unit := '1 kg';
        ELSE
          v_mrp := 75.00 + (v_idx * 45);
          v_price := v_mrp * 0.85;
          v_unit := '1 pack';
        END IF;

        PERFORM pg_temp.seed_product(
          v_rec.cat_name,
          v_rec.sec_name,
          v_prod_name,
          v_slug,
          v_brand,
          v_sku,
          v_unit,
          ROUND(v_mrp, 2),
          ROUND(v_price, 2),
          ROUND(v_price, 2),
          30 + (v_idx * 10),
          jsonb_build_object('demo', true, 'automated_seed', true),
          v_unit,
          (v_idx = 1)
        );
      END LOOP;
    END IF;
  END LOOP;
END;
$$;

COMMIT;
