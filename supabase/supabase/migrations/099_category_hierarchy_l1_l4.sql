-- 099: Normalise catalog to L1 (sections) > L2 (categories, parent null) > L3 (categories, parent = L2) > L4 (products on L3)
-- Safe/idempotent: backs up first, never deletes rows, keeps all ids referenced by orders / service_requests / stores.

-- 0. BACKUP (schema not exposed through the API)
create schema if not exists catalog_backup;
create table if not exists catalog_backup.categories_20261024      as table public.categories;
create table if not exists catalog_backup.sections_20261024        as table public.sections;
create table if not exists catalog_backup.section_groups_20261024  as table public.section_groups;
create table if not exists catalog_backup.products_cat_map_20261024 as
  select id, category_id, section_id, name from public.products;
revoke all on schema catalog_backup from anon, authenticated;


-- 1. helper: find-or-create a category node
create or replace function pg_temp.mk(p_section uuid, p_parent uuid, p_name text, p_sort int, p_type text)
returns uuid language plpgsql as $$
declare v uuid;
begin
  select id into v from public.categories
   where section_id = p_section and parent_id is not distinct from p_parent and lower(btrim(name)) = lower(btrim(p_name)) limit 1;
  if v is null then
    insert into public.categories(name, section_id, parent_id, sort_order, is_active, item_type)
    values (btrim(p_name), p_section, p_parent, p_sort, true, p_type::public.catalog_item_type) returning id into v;
  else
    update public.categories set sort_order = p_sort, name = btrim(p_name), is_active = true where id = v;
  end if;
  return v;
end $$;

-- 2. re-home / rename existing rows (ids preserved, so service_requests, stores and orders stay valid)
update public.categories set name = 'Snacks'              where id = 'a54b63d6-dd7f-4bca-96e2-85d0ddc0d36a';
update public.categories set name = 'Dairy & Eggs'        where id = '57865391-9514-493e-9e2f-e69b1d272184';
update public.categories set name = 'Fruits & Vegetables' where id = '5cab4b49-fbea-4a73-8b3d-35a28107fa3d';
update public.categories set section_id = 'b2222222-2222-4222-b222-222222222222', name = btrim(name)
  where id in ('ee3fd3a4-f248-4c43-918a-e0c0747bc0ca','dfa231ad-9111-479c-823e-dcf32c471147');          -- Kids/Maternity Wear -> Baby & Kids
update public.categories set section_id = 'b3333333-3333-4333-b333-333333333333', parent_id = null
  where id = '4c78ddda-e788-4631-a2b7-8814bfab9c3e';                                                      -- Home Appliances -> Electronics
update public.sections set group_id = (select id from public.section_groups where slug = 'electronics-home')
  where name = 'Automotive';                                                                              -- Automotive is a product vertical, not a service
update public.products set name = btrim(name) where name <> btrim(name);

-- Re-homing cascades: update child categories and products to match updated parent section_id
update public.categories child
set section_id = parent.section_id
from public.categories parent
where child.parent_id = parent.id and child.section_id <> parent.section_id;

update public.products p
set section_id = c.section_id
from public.categories c
where p.category_id = c.id and p.section_id <> c.section_id;

-- 3. build L2 / L3
do $$
declare s uuid; l2 uuid; i int; j int;
begin
  select id into s from public.sections where name = 'Grocery & Essentials';
  l2 := pg_temp.mk(s, null, 'Rice & Grains', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Basmati Rice', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Raw & Boiled Rice', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Poha & Millets', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Dals & Pulses', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Toor Dal', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Moong & Masoor Dal', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Urad & Other Pulses', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Flours & Batters', 30, 'physical');
  perform pg_temp.mk(s, l2, 'Wheat & Atta', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Rice & Millet Flours', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Idli & Dosa Batter', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Cooking Oils & Ghee', 40, 'physical');
  perform pg_temp.mk(s, l2, 'Cooking Oils', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Ghee & Butter', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Gingelly & Coconut Oil', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Spices & Masalas', 50, 'physical');
  perform pg_temp.mk(s, l2, 'Whole Spices', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Ground Spices', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Masala Blends', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Snacks', 60, 'physical');
  perform pg_temp.mk(s, l2, 'Chips & Namkeen', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Nuts & Trail Mix', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Chocolates & Sweets', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Beverages', 70, 'physical');
  perform pg_temp.mk(s, l2, 'Soft Drinks & Sparkling', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Juices & Fruit Drinks', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Tea & Coffee', 30, 'physical');
  perform pg_temp.mk(s, l2, 'Energy Drinks', 40, 'physical');
  l2 := pg_temp.mk(s, null, 'Cookies & Biscuits', 80, 'physical');
  perform pg_temp.mk(s, l2, 'Biscuits', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Cookies', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Cream Biscuits', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Dairy & Eggs', 90, 'physical');
  perform pg_temp.mk(s, l2, 'Milk', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Curd & Yogurt', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Eggs', 30, 'physical');
  perform pg_temp.mk(s, l2, 'Paneer & Cheese', 40, 'physical');
  l2 := pg_temp.mk(s, null, 'Fruits & Vegetables', 100, 'physical');
  perform pg_temp.mk(s, l2, 'Fresh Fruits', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Fresh Vegetables', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Leafy Greens', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Household & Cleaning', 110, 'physical');
  perform pg_temp.mk(s, l2, 'Detergents', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Dishwash', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Floor & Surface Cleaners', 30, 'physical');
  select id into s from public.sections where name = 'Meat';
  l2 := pg_temp.mk(s, null, 'Chicken', 10, 'weighted');
  perform pg_temp.mk(s, l2, 'Boneless Chicken', 10, 'weighted');
  perform pg_temp.mk(s, l2, 'Curry Cut Chicken', 20, 'weighted');
  l2 := pg_temp.mk(s, null, 'Mutton', 20, 'weighted');
  perform pg_temp.mk(s, l2, 'Curry Cut Mutton', 10, 'weighted');
  perform pg_temp.mk(s, l2, 'Mutton Keema', 20, 'weighted');
  l2 := pg_temp.mk(s, null, 'Fish & Seafood', 30, 'weighted');
  perform pg_temp.mk(s, l2, 'Sea Fish', 10, 'weighted');
  perform pg_temp.mk(s, l2, 'River Fish', 20, 'weighted');
  perform pg_temp.mk(s, l2, 'Prawns & Crabs', 30, 'weighted');
  select id into s from public.sections where name = 'Fashion & Lifestyle';
  l2 := pg_temp.mk(s, null, 'Men''s Wear', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Shirts & T-Shirts', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Jeans & Trousers', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Ethnic Wear', 30, 'physical');
  perform pg_temp.mk(s, l2, 'Innerwear', 40, 'physical');
  l2 := pg_temp.mk(s, null, 'Women''s Wear', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Sarees', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Kurtas & Kurtis', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Tops & Dresses', 30, 'physical');
  perform pg_temp.mk(s, l2, 'Innerwear', 40, 'physical');
  l2 := pg_temp.mk(s, null, 'Footwear', 30, 'physical');
  perform pg_temp.mk(s, l2, 'Men''s Footwear', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Women''s Footwear', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Sandals & Slippers', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Accessories', 40, 'physical');
  perform pg_temp.mk(s, l2, 'Watches', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Bags & Wallets', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Jewellery', 30, 'physical');
  select id into s from public.sections where name = 'Electronics & Appliances';
  l2 := pg_temp.mk(s, null, 'Mobiles & Accessories', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Smartphones', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Chargers & Cables', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Earphones & Headphones', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Home Appliances', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Fans & Coolers', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Kitchen Appliances', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Irons & Heaters', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Computers & Laptops', 30, 'physical');
  perform pg_temp.mk(s, l2, 'Laptops', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Keyboards & Mice', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Storage & Pen Drives', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'TVs & Audio', 40, 'physical');
  perform pg_temp.mk(s, l2, 'Televisions', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Speakers', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Home Theatres', 30, 'physical');
  select id into s from public.sections where name = 'Home & Living';
  l2 := pg_temp.mk(s, null, 'Furniture', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Beds & Mattresses', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Sofas & Chairs', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Tables & Storage', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Kitchen & Dining', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Cookware', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Dinnerware', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Storage Containers', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Home Decor', 30, 'physical');
  perform pg_temp.mk(s, l2, 'Wall Art & Frames', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Lighting', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Plants & Planters', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Bedding & Furnishing', 40, 'physical');
  perform pg_temp.mk(s, l2, 'Bedsheets', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Curtains', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Pillows & Blankets', 30, 'physical');
  select id into s from public.sections where name = 'Food & Dining';
  l2 := pg_temp.mk(s, null, 'Meals & Combos', 10, 'menu');
  perform pg_temp.mk(s, l2, 'Veg Meals', 10, 'menu');
  perform pg_temp.mk(s, l2, 'Non-Veg Meals', 20, 'menu');
  perform pg_temp.mk(s, l2, 'Biryani', 30, 'menu');
  l2 := pg_temp.mk(s, null, 'Fast Food', 20, 'menu');
  perform pg_temp.mk(s, l2, 'Burgers & Wraps', 10, 'menu');
  perform pg_temp.mk(s, l2, 'Pizza', 20, 'menu');
  perform pg_temp.mk(s, l2, 'Fried Snacks', 30, 'menu');
  l2 := pg_temp.mk(s, null, 'Bakery & Desserts', 30, 'menu');
  perform pg_temp.mk(s, l2, 'Cakes', 10, 'menu');
  perform pg_temp.mk(s, l2, 'Pastries', 20, 'menu');
  perform pg_temp.mk(s, l2, 'Ice Cream & Sweets', 30, 'menu');
  select id into s from public.sections where name = 'Baby & Kids';
  l2 := pg_temp.mk(s, null, 'Baby Care', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Diapers & Wipes', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Baby Bath & Skin', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Feeding Essentials', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Kids Wear', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Boys Wear', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Girls Wear', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Infant Wear', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Toys & Games', 30, 'physical');
  perform pg_temp.mk(s, l2, 'Soft Toys', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Educational Toys', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Outdoor Games', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Maternity Wear', 40, 'physical');
  perform pg_temp.mk(s, l2, 'Maternity Tops & Kurtis', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Maternity Dresses', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Nursing Wear', 30, 'physical');
  select id into s from public.sections where name = 'Automotive';
  l2 := pg_temp.mk(s, null, 'Car Accessories', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Seat Covers', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Car Care & Cleaning', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Car Electronics', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Bike Accessories', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Helmets', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Bike Covers & Guards', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Riding Gear', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Oils & Lubricants', 30, 'physical');
  perform pg_temp.mk(s, l2, 'Engine Oil', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Brake & Coolant', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Grease & Additives', 30, 'physical');
  l2 := pg_temp.mk(s, null, 'Tyres & Batteries', 40, 'physical');
  perform pg_temp.mk(s, l2, 'Car Tyres', 10, 'physical');
  perform pg_temp.mk(s, l2, 'Bike Tyres', 20, 'physical');
  perform pg_temp.mk(s, l2, 'Batteries', 30, 'physical');
  select id into s from public.sections where name = 'Services';
  l2 := pg_temp.mk(s, null, 'Home Repairs', 10, 'service');
  perform pg_temp.mk(s, l2, 'Electrician', 10, 'service');
  perform pg_temp.mk(s, l2, 'Plumber', 20, 'service');
  perform pg_temp.mk(s, l2, 'Carpenter', 30, 'service');
  perform pg_temp.mk(s, l2, 'Painter', 40, 'service');
  l2 := pg_temp.mk(s, null, 'Appliance Servicing', 20, 'service');
  perform pg_temp.mk(s, l2, 'AC Repair', 10, 'service');
  perform pg_temp.mk(s, l2, 'Washing Machine Repair', 20, 'service');
  perform pg_temp.mk(s, l2, 'Refrigerator Repair', 30, 'service');
  perform pg_temp.mk(s, l2, 'TV Repair', 40, 'service');
  l2 := pg_temp.mk(s, null, 'Cleaning Services', 30, 'service');
  perform pg_temp.mk(s, l2, 'Home Deep Cleaning', 10, 'service');
  perform pg_temp.mk(s, l2, 'Bathroom Cleaning', 20, 'service');
  perform pg_temp.mk(s, l2, 'Sofa & Carpet Cleaning', 30, 'service');
end $$;

-- 4. place existing products on L3 (L4 = product). Prices, images, variants, stock untouched.
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Basmati Rice (1kg Pouch)' and c3.name = 'Basmati Rice' and c2.name = 'Rice & Grains' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Ponni Raw Rice (25kg Bag)' and c3.name = 'Raw & Boiled Rice' and c2.name = 'Rice & Grains' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Toor Dal / Thuvaram Paruppu (250g)' and c3.name = 'Toor Dal' and c2.name = 'Dals & Pulses' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Ulunthu (500g)' and c3.name = 'Urad & Other Pulses' and c2.name = 'Dals & Pulses' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Pure Cow Ghee (200ml Jar)' and c3.name = 'Ghee & Butter' and c2.name = 'Cooking Oils & Ghee' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Sunflower Oil (1L Pouch)' and c3.name = 'Cooking Oils' and c2.name = 'Cooking Oils & Ghee' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Apple' and c3.name = 'Fresh Fruits' and c2.name = 'Fruits & Vegetables' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'ACT II Butter Delite Instant Popcorn' and c3.name = 'Chips & Namkeen' and c2.name = 'Snacks' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Lay''s India''s Magic Masala Potato Chips' and c3.name = 'Chips & Namkeen' and c2.name = 'Snacks' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Farmley Premium Panchmeva Trail Mix' and c3.name = 'Nuts & Trail Mix' and c2.name = 'Snacks' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Happilo Premium Californian Almonds' and c3.name = 'Nuts & Trail Mix' and c2.name = 'Snacks' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Amul 99% Cacao Dark Chocolate' and c3.name = 'Chocolates & Sweets' and c2.name = 'Snacks' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Cadbury Dairy Milk Silk' and c3.name = 'Chocolates & Sweets' and c2.name = 'Snacks' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Chocolate' and c3.name = 'Chocolates & Sweets' and c2.name = 'Snacks' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Catch Clear Lemon Flavoured Sparkling Water' and c3.name = 'Soft Drinks & Sparkling' and c2.name = 'Beverages' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Maaza Mango Drink' and c3.name = 'Juices & Fruit Drinks' and c2.name = 'Beverages' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Cothas Coffee Speciality Blend Filter Coffee' and c3.name = 'Tea & Coffee' and c2.name = 'Beverages' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Wagh Bakri Spiced Masala Tea' and c3.name = 'Tea & Coffee' and c2.name = 'Beverages' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Parle Monaco Classic Regular Biscuits' and c3.name = 'Biscuits' and c2.name = 'Cookies & Biscuits' and c3.section_id = (select id from public.sections where name = 'Grocery & Essentials');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Fan' and c3.name = 'Fans & Coolers' and c2.name = 'Home Appliances' and c3.section_id = (select id from public.sections where name = 'Electronics & Appliances');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Boneless Chicken' and c3.name = 'Boneless Chicken' and c2.name = 'Chicken' and c3.section_id = (select id from public.sections where name = 'Meat');
update public.products p set category_id = c3.id, section_id = c3.section_id
 from public.categories c3 join public.categories c2 on c2.id = c3.parent_id
 where btrim(p.name) = 'Mutton' and c3.name = 'Curry Cut Mutton' and c2.name = 'Mutton' and c3.section_id = (select id from public.sections where name = 'Meat');

update public.cart_items ci set section_id = p.section_id from public.products p where p.id = ci.product_id and ci.section_id <> p.section_id;

-- 5. integrity: catalog has at most 2 category levels (L2 where parent_id is null, L3 where parent_id = L2)
do $$ begin
  -- Reject any category whose parent has a parent (which would be depth > 2)
  if exists (
    select 1
    from public.categories c
    join public.categories p on p.id = c.parent_id
    where p.parent_id is not null
  ) then
    raise exception 'category depth > 2 (categories can only be L2 and L3)';
  end if;

  if exists (
    select 1
    from public.products p
    join public.categories c on c.id = p.category_id
    where c.section_id <> p.section_id
  ) then
    raise exception 'product/category section mismatch';
  end if;
end $$;
