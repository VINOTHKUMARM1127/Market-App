const fs = require('fs');
const path = require('path');

// Parse .env
const envPath = path.resolve(__dirname, '../.env');
const envContent = fs.readFileSync(envPath, 'utf8');
const env = {};
envContent.split(/\r?\n/).forEach(line => {
  const match = line.match(/^\s*([^#=]+)\s*=\s*(.*)$/);
  if (match) {
    let val = match[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[match[1].trim()] = val;
  }
});

const { createClient } = require('@supabase/supabase-js');
const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY);

async function inspect() {
  console.log('Connecting to Supabase at:', env.SUPABASE_URL);

  const { data: sections, error: secErr } = await supabase
    .from('sections')
    .select('*')
    .limit(1);
  if (secErr) console.error('Sections error:', secErr);
  else if (sections.length > 0) console.log('Sections columns:', Object.keys(sections[0]), 'Sample:', sections[0]);

  const { data: categories, error: catErr } = await supabase
    .from('categories')
    .select('id, name, parent_id, section_id, image_url, is_active')
    .limit(10);
  if (catErr) console.error('Categories error:', catErr);
  else console.log(`Sample categories:`, categories.slice(0, 3));

  const { data: allProducts, error: prodErr } = await supabase
    .from('products')
    .select('id, name, slug, category_id, images, attributes, is_active');
  if (prodErr) console.error('Products error:', prodErr);
  else {
    console.log(`Total products: ${allProducts.length}`);
    allProducts.forEach((p, i) => {
      console.log(`[${i+1}] ${p.name} | slug: ${p.slug} | attrs: ${JSON.stringify(p.attributes)} | images: ${(p.images||[]).length}`);
    });
  }

  const { data: migrations, error: migErr } = await supabase
    .from('_prisma_migrations')
    .select('*');
  if (migErr) {
    const { data: sMig, error: sErr } = await supabase.from('schema_migrations').select('*');
    if (sErr) console.log('schema_migrations not accessible via anon');
    else console.log('schema_migrations:', sMig);
  } else {
    console.log('migrations:', migrations);
  }

  // Find a valid L3 category
  const { data: leafCat } = await supabase
    .from('categories')
    .select('id, name, parent_id, section_id')
    .not('parent_id', 'is', null)
    .limit(1);
  console.log('Leaf category found:', leafCat);

  const { data: report, error: rpcErr } = await supabase.rpc('get_catalog_health_report');
  console.log('CATALOG HEALTH REPORT:', JSON.stringify(report, null, 2), rpcErr);

  const { data: demoProds, count: demoCount } = await supabase
    .from('products')
    .select('id, name, slug, attributes, images', { count: 'exact' })
    .contains('attributes', { demo: true });
  console.log('Total Demo Products with attributes.demo = true:', demoCount);
  if (demoProds && demoProds.length > 0) {
    console.log('Sample demo product:', demoProds[0]);
  }
}

inspect().catch(console.error);
