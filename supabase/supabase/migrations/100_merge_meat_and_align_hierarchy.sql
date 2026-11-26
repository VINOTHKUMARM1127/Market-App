-- 100_merge_meat_and_align_hierarchy.sql
-- 1. Merge Meat section into Grocery & Essentials > Fresh Meat (L2) with Chicken, Mutton, Fish & Seafood (L3)
-- 2. Deactivate old Meat section and old Meat categories (do not delete to preserve FK references)
-- 3. Re-point existing meat products to the new L3 categories under Grocery
-- 4. Rebuild full L2 and L3 hierarchy across all 7 product sections per spec
-- Fully idempotent.

BEGIN;

-- 1. Helper function for category creation/upsert
CREATE OR REPLACE FUNCTION pg_temp.mk_cat(
  p_section UUID,
  p_parent UUID,
  p_name TEXT,
  p_sort INT,
  p_type TEXT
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
    VALUES (BTRIM(p_name), p_section, p_parent, p_sort, true, p_type::public.catalog_item_type)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.categories
    SET sort_order = p_sort,
        name = BTRIM(p_name),
        is_active = true,
        item_type = p_type::public.catalog_item_type
    WHERE id = v_id;
  END IF;

  RETURN v_id;
END;
$$;

-- 2. Meat section merge into Grocery & Essentials
DO $$
DECLARE
  v_grocery_sec UUID := '0a9ef323-e1c6-4bf5-acd1-6ae35bbf2c58';
  v_meat_sec    UUID := 'f7f5ed83-d0e9-4859-a063-18a428779cfd';
  v_fresh_meat_l2 UUID;
  v_chicken_l3    UUID;
  v_mutton_l3     UUID;
  v_fish_l3       UUID;
  v_eggs_l3       UUID;
BEGIN
  -- Verify Grocery section exists
  IF NOT EXISTS (SELECT 1 FROM public.sections WHERE id = v_grocery_sec) THEN
    SELECT id INTO v_grocery_sec FROM public.sections WHERE name IN ('Grocery & Essentials', 'Groceries') LIMIT 1;
  END IF;

  -- Create Fresh Meat L2 under Grocery
  v_fresh_meat_l2 := pg_temp.mk_cat(v_grocery_sec, NULL, 'Fresh Meat', 105, 'weighted');
  v_chicken_l3    := pg_temp.mk_cat(v_grocery_sec, v_fresh_meat_l2, 'Chicken', 10, 'weighted');
  v_mutton_l3     := pg_temp.mk_cat(v_grocery_sec, v_fresh_meat_l2, 'Mutton', 20, 'weighted');
  v_fish_l3       := pg_temp.mk_cat(v_grocery_sec, v_fresh_meat_l2, 'Fish & Seafood', 30, 'weighted');
  v_eggs_l3       := pg_temp.mk_cat(v_grocery_sec, v_fresh_meat_l2, 'Eggs & Marinades', 40, 'weighted');

  -- Re-point any products from old Meat section to new Grocery > Fresh Meat L3s
  UPDATE public.products
  SET category_id = v_chicken_l3,
      section_id = v_grocery_sec
  WHERE (section_id = v_meat_sec OR category_id IN (SELECT id FROM public.categories WHERE section_id = v_meat_sec))
    AND (LOWER(name) LIKE '%chicken%' OR LOWER(name) LIKE '%poultry%');

  UPDATE public.products
  SET category_id = v_mutton_l3,
      section_id = v_grocery_sec
  WHERE (section_id = v_meat_sec OR category_id IN (SELECT id FROM public.categories WHERE section_id = v_meat_sec))
    AND (LOWER(name) LIKE '%mutton%' OR LOWER(name) LIKE '%goat%' OR LOWER(name) LIKE '%lamb%');

  UPDATE public.products
  SET category_id = v_fish_l3,
      section_id = v_grocery_sec
  WHERE (section_id = v_meat_sec OR category_id IN (SELECT id FROM public.categories WHERE section_id = v_meat_sec))
    AND (LOWER(name) LIKE '%fish%' OR LOWER(name) LIKE '%prawn%' OR LOWER(name) LIKE '%crab%' OR LOWER(name) LIKE '%seafood%');

  -- Fallback for any remaining products in old Meat section
  UPDATE public.products
  SET category_id = v_chicken_l3,
      section_id = v_grocery_sec
  WHERE section_id = v_meat_sec;

  -- Deactivate old Meat section and its categories
  UPDATE public.sections SET is_active = false WHERE id = v_meat_sec;
  UPDATE public.categories SET is_active = false WHERE section_id = v_meat_sec;

  -- Update cart_items referencing moved products
  UPDATE public.cart_items ci
  SET section_id = p.section_id
  FROM public.products p
  WHERE p.id = ci.product_id AND ci.section_id <> p.section_id;

END;
$$;


-- 3. Rebuild full L2 and L3 hierarchy for all 7 Product Sections
DO $$
DECLARE
  v_sec UUID;
  v_l2  UUID;
BEGIN
  -- =========================================================================
  -- SECTION 1: Grocery & Essentials ('0a9ef323-e1c6-4bf5-acd1-6ae35bbf2c58')
  -- =========================================================================
  v_sec := '0a9ef323-e1c6-4bf5-acd1-6ae35bbf2c58';
  IF NOT EXISTS (SELECT 1 FROM public.sections WHERE id = v_sec) THEN
    SELECT id INTO v_sec FROM public.sections WHERE name IN ('Grocery & Essentials', 'Groceries') LIMIT 1;
  END IF;

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Rice & Grains', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Basmati Rice', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Raw & Boiled Rice', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Poha & Millets', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Millets & Other Grains', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Dals & Pulses', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Toor Dal', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Moong & Masoor Dal', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Urad & Other Pulses', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Chana & Rajma', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Flours & Batters', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Wheat & Atta', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Rice & Millet Flours', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Idli & Dosa Batter', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Besan & Sooji', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Cooking Oils & Ghee', 40, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Cooking Oils', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Ghee & Butter', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Gingelly & Coconut Oil', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Mustard & Groundnut Oil', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Spices & Masalas', 50, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Whole Spices', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Ground Spices', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Masala Blends', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Salt & Sugar', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Snacks', 60, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Chips & Namkeen', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Nuts & Trail Mix', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Chocolates & Sweets', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Noodles & Pasta', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Beverages', 70, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Soft Drinks & Sparkling', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Juices & Fruit Drinks', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Tea & Coffee', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Energy Drinks', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Cookies & Biscuits', 80, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Biscuits', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Cookies', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Cream Biscuits', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Rusks & Wafers', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Dairy & Eggs', 90, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Milk', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Curd & Yogurt', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Eggs', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Paneer & Cheese', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Fruits & Vegetables', 100, 'weighted');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Fresh Fruits', 10, 'weighted');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Fresh Vegetables', 20, 'weighted');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Leafy Greens', 30, 'weighted');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Exotic Fruits & Veggies', 40, 'weighted');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Household & Cleaning', 110, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Detergents', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Dishwash', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Floor & Surface Cleaners', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Repellents & Fresheners', 40, 'physical');


  -- =========================================================================
  -- SECTION 2: Fashion & Lifestyle ('afd30611-3e1f-44dd-9250-cd0bf025c910')
  -- Spec breakdown: Clothing, Footwear, Jewellery, Accessories, Beauty, Personal Care
  -- =========================================================================
  v_sec := 'afd30611-3e1f-44dd-9250-cd0bf025c910';
  IF NOT EXISTS (SELECT 1 FROM public.sections WHERE id = v_sec) THEN
    SELECT id INTO v_sec FROM public.sections WHERE name IN ('Fashion & Lifestyle', 'Clothing') LIMIT 1;
  END IF;

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Clothing', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Shirts & T-Shirts', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Jeans & Trousers', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Ethnic Wear', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Sarees', 40, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Kurtas & Kurtis', 50, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Tops & Dresses', 60, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Innerwear', 70, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Footwear', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Men''s Footwear', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Women''s Footwear', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Sandals & Slippers', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Sports Shoes', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Jewellery', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Fashion Jewellery', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Silver Jewellery', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Traditional Jewellery', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Earrings & Rings', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Accessories', 40, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Watches', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Bags & Wallets', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Belts & Sunglasses', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Caps & Hats', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Beauty', 50, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Makeup', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Skincare', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Haircare', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Fragrances & Deos', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Personal Care', 60, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Bath & Body', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Oral Care', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Grooming & Shaving', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Sanitary & Hygiene', 40, 'physical');


  -- =========================================================================
  -- SECTION 3: Electronics & Appliances ('b3333333-3333-4333-b333-333333333333')
  -- =========================================================================
  v_sec := 'b3333333-3333-4333-b333-333333333333';
  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Mobiles & Accessories', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Smartphones', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Chargers & Cables', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Earphones & Headphones', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Cases & Covers', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Home Appliances', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Fans & Coolers', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Kitchen Appliances', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Irons & Heaters', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Washing Machines & Fridges', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Computers & Laptops', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Laptops', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Keyboards & Mice', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Storage & Pen Drives', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Monitors & Screens', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'TVs & Audio', 40, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Televisions', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Speakers', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Home Theatres', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Soundbars', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Smart Devices & Wearables', 50, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Smartwatches', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Fitness Bands', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Smart Bulbs & Plugs', 30, 'physical');


  -- =========================================================================
  -- SECTION 4: Home & Living ('b4444444-4444-4444-b444-444444444444')
  -- =========================================================================
  v_sec := 'b4444444-4444-4444-b444-444444444444';
  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Furniture', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Beds & Mattresses', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Sofas & Chairs', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Tables & Storage', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Office Chairs & Desks', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Kitchen & Dining', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Cookware', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Dinnerware', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Storage Containers', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Water Bottles & Flasks', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Home Decor', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Wall Art & Frames', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Lighting', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Plants & Planters', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Clocks & Mirrors', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Bedding & Furnishing', 40, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Bedsheets', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Curtains', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Pillows & Blankets', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Rugs & Mats', 40, 'physical');


  -- =========================================================================
  -- SECTION 5: Food & Dining ('b1111111-1111-4111-b111-111111111111')
  -- item_type = 'menu'
  -- =========================================================================
  v_sec := 'b1111111-1111-4111-b111-111111111111';
  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Meals & Combos', 10, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Veg Meals', 10, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Non-Veg Meals', 20, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Biryani', 30, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'South Indian Thali', 40, 'menu');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Fast Food', 20, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Burgers & Wraps', 10, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Pizza', 20, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Fried Snacks', 30, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Sandwiches & Rolls', 40, 'menu');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Bakery & Desserts', 30, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Cakes', 10, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Pastries', 20, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Ice Cream & Sweets', 30, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Breads & Buns', 40, 'menu');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'South Indian Special', 40, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Dosa & Idli', 10, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Parotta & Chappathi', 20, 'menu');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Vada & Sambar', 30, 'menu');


  -- =========================================================================
  -- SECTION 6: Baby & Kids ('b2222222-2222-4222-b222-222222222222')
  -- =========================================================================
  v_sec := 'b2222222-2222-4222-b222-222222222222';
  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Baby Care', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Diapers & Wipes', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Baby Bath & Skin', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Feeding Essentials', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Baby Healthcare', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Kids Wear', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Boys Wear', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Girls Wear', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Infant Wear', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Kids Footwear', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Toys & Games', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Soft Toys', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Educational Toys', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Outdoor Games', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Board Games & Puzzles', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Maternity Wear', 40, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Maternity Tops & Kurtis', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Maternity Dresses', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Nursing Wear', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Maternity Pillows & Care', 40, 'physical');


  -- =========================================================================
  -- SECTION 7: Automotive ('b5555555-5555-4555-b555-555555555555')
  -- Includes Bicycles, Electric Scooters per spec (vehicle_inquiry)
  -- =========================================================================
  v_sec := 'b5555555-5555-4555-b555-555555555555';
  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Car Accessories', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Seat Covers', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Car Care & Cleaning', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Car Electronics', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Car Perfumes & Fresheners', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Bike Accessories', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Helmets', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Bike Covers & Guards', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Riding Gear', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Mobile Mounts', 40, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Oils & Lubricants', 30, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Engine Oil', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Brake & Coolant', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Grease & Additives', 30, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Tyres & Batteries', 40, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Car Tyres', 10, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Bike Tyres', 20, 'physical');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Batteries', 30, 'physical');

  v_l2 := pg_temp.mk_cat(v_sec, NULL, 'Vehicles & Mobility', 50, 'vehicle_inquiry');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Bicycles', 10, 'vehicle_inquiry');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Electric Scooters', 20, 'vehicle_inquiry');
  PERFORM pg_temp.mk_cat(v_sec, v_l2, 'Pre-Owned Two Wheelers', 30, 'vehicle_inquiry');

END;
$$;

COMMIT;
