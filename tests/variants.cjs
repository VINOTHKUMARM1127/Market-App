const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
process.chdir(require('node:path').resolve(__dirname, '..'));
const db = new PGlite();
const run = sql => db.exec(sql);
const one = async sql => (await db.query(sql)).rows[0];
(async () => {
  await run(`
    create schema market_private; create schema auth;
    create role authenticated; create role anon; create role service_role;
    create function auth.uid() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
    create function get_admin_store_id() returns uuid language sql as $$ select '22222222-2222-2222-2222-222222222222'::uuid $$;
    create domain store_status as text;
    create domain catalog_item_type as text;
    create domain payment_method as text;
    create domain order_status as text;
    create table stores(id uuid,owner_id uuid,status text,fulfillment_mode text,is_admin_store boolean);
    create table products(id uuid primary key,name text,section_id uuid,category_id uuid,is_active boolean,stock_quantity integer,price numeric,
      mrp numeric,slug text,description text,images jsonb,unit text,brand text,sku text,discount_price numeric,attributes jsonb,
      is_featured bool,created_at timestamptz,has_variants bool,default_price numeric,min_price numeric);
    create table categories(id uuid,name text,slug text,parent_id uuid,is_active bool,item_type text);
    create table sections(id uuid,name text,theme_color text,group_id uuid,is_active bool);
    create table section_groups(id uuid,is_active bool);
    create table popular_products(product_id uuid,order_count integer);
    create table store_products(id uuid primary key,store_id uuid,product_id uuid,price numeric,mrp numeric,stock_quantity int,is_available boolean,created_at timestamptz);
    create table product_variants(id uuid primary key,product_id uuid,is_active bool,label text,sort_order int,is_default bool,price numeric,mrp numeric,sku text,created_at timestamptz);
    create table orders(id uuid default gen_random_uuid(),customer_id uuid,section_id uuid,store_id uuid,payment_method text,
      delivery_address text,delivery_lat float8,delivery_lng float8,total numeric,delivery_charge numeric,platform_fee numeric,status order_status default 'pending');
    create table order_items(id uuid default gen_random_uuid(),order_id uuid,product_id uuid,product_name text,quantity numeric,unit_price numeric,
      total_price numeric,variant_id uuid,variant_label text,section_id uuid);
    create table market_private.inventory_reservations(order_id uuid,order_item_id uuid,product_id uuid,store_product_id uuid,quantity int);
    create function check_delivery_zone(float8,float8) returns table(in_range bool, delivery_charge numeric,platform_fee_percent numeric)
      language sql as $$select true,0::numeric,0::numeric$$;
    insert into stores values(auth.uid(),auth.uid(),'approved','self_fulfilled',false);
    insert into products(id,name,section_id,category_id,is_active) values(auth.uid(),'Rice',auth.uid(),auth.uid(),true);
    insert into categories values(auth.uid(),'Food',null,null,true,'physical');
    insert into sections values(auth.uid(),'Groceries',null,null,true);
    insert into store_products values(auth.uid(),auth.uid(),auth.uid(),40,null,10,true,now());
    insert into product_variants values(auth.uid(),auth.uid(),true,'1 kg',1,true,30,null,null,now()),
      (get_admin_store_id(),auth.uid(),true,'2 kg',2,false,60,null,null,now());
    grant usage on schema auth to authenticated;
    grant select on stores,product_variants,store_products to authenticated;
  `);
  await run(fs.readFileSync('supabase/supabase/migrations/20261222145308_store_variant_inventory.sql','utf8'));
  await run(fs.readFileSync('supabase/supabase/migrations/20261225072010_include_sold_out_packs.sql','utf8'));
  assert.equal((await one('select * from store_catalog')).price,'40');
  await run(`
    create trigger reserve after insert on order_items for each row execute function market_private.reserve_order_stock();
    create trigger release after update of status on orders for each row when (new.status='cancelled') execute function market_private.release_order_stock();
    set role authenticated;
    insert into store_variant_inventory values(auth.uid(),auth.uid(),55,3),(auth.uid(),get_admin_store_id(),95,8);
    reset role;
    set marketplace.reserve_checkout_stock='on';
  `);
  const catalog = async () => (await one('select list_products(p_store_id=>auth.uid()) as data')).data.items[0];
  assert.equal((await catalog()).variants.length,2);
  assert.equal((await catalog()).price,55);
  const buy = (variant, quantity) => one(`select market_private.place_order(auth.uid(),auth.uid(),
    jsonb_build_array(jsonb_build_object('product_id',auth.uid(),'variant_id',${variant},'quantity',${quantity})), 'razorpay','Test',0,0)`);
  await assert.rejects(buy('null',1), /available variant/);
  await assert.rejects(buy('auth.uid()',4), /available variant/);
  await assert.rejects(one(`select market_private.place_order(auth.uid(),auth.uid(),
    jsonb_build_array(jsonb_build_object('product_id',auth.uid(),'variant_id',auth.uid(),'quantity',1,'quoted_unit_price',30)),
    'razorpay','Test',0,0)`), /price changed/);
  await buy('auth.uid()',3);
  assert.equal(Number((await one('select total from orders')).total),165);
  assert.equal((await one('select variant_label from order_items')).variant_label,'1 kg');
  assert.equal((await catalog()).price,95);
  assert.equal((await one('select stock_quantity from store_products')).stock_quantity,10);
  await run("update orders set status='cancelled';update orders set status='cancelled'");
  assert.equal((await catalog()).stock_quantity,11);
  await run('update store_variant_inventory set stock_quantity=0');
  assert.equal((await catalog()).stock_quantity,0);
  assert.equal((await catalog()).variants.length,0);
  await run('update store_products set is_available=false');
  assert.equal(await catalog(),undefined);
  await run(`
    update store_products set is_available=true;
    update store_variant_inventory set stock_quantity=4;

    create table market_private.checkouts(customer_id uuid,request_id text,parameters jsonb,
      order_ids uuid[] default '{}',created_at timestamptz default now(),primary key(customer_id,request_id));
    create function market_private.check_minimum_order_subtotal(uuid[]) returns void language sql as $$ select $$;
    create function market_private.consume_order_cart(uuid) returns void language sql as $$ select $$;
  `);
  await run(fs.readFileSync('supabase/supabase/migrations/20261225072335_validate_displayed_quote.sql','utf8'));
  const checkout = amount => one(`select * from place_market_checkout('test-quoted-price-001',
    jsonb_build_array(jsonb_build_object('section_id',auth.uid(),'quoted_amount',${amount},
      'items',jsonb_build_array(jsonb_build_object('product_id',auth.uid(),'variant_id',auth.uid(),'quantity',1,'quoted_unit_price',55)))),
    auth.uid(),'razorpay','Test',0,0)`);
  await assert.rejects(checkout(60), /checkout price changed/);
  assert.equal((await catalog()).stock_quantity,8);
  const order=await checkout(55);
  assert.equal(+order.amount,55);
  assert.equal((await checkout(55)).order_id,order.order_id);
  assert.equal((await catalog()).stock_quantity,7);
  await run("update stores set owner_id=get_admin_store_id(); set role authenticated");
  assert.equal((await db.query('update store_variant_inventory set stock_quantity=999 returning *')).rows.length,0);
  console.log('PASS: seller access, store prices, pack requirements, oversell, checkout total, cancellation, isolated stock');
})().catch(e=>{console.error(e.message,e.where?.slice(-300));process.exitCode=1}).finally(()=>db.close());
