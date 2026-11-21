const { createClient } = require('@supabase/supabase-js');
const https = require('https');
const http = require('http');
const { env } = require('./r2_client');

const supabaseUrl = env.SUPABASE_URL;
const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

function checkUrl(url) {
  return new Promise((resolve) => {
    const client = url.startsWith('https') ? https : http;
    const req = client.request(url, { method: 'HEAD', timeout: 8000 }, (res) => {
      resolve({
        statusCode: res.statusCode,
        contentType: res.headers['content-type'],
        contentLength: res.headers['content-length'],
        cors: res.headers['access-control-allow-origin'],
        cacheControl: res.headers['cache-control']
      });
    });
    req.on('error', (err) => resolve({ error: err.message }));
    req.on('timeout', () => { req.destroy(); resolve({ error: 'timeout' }); });
    req.end();
  });
}

async function verify() {
  console.log('=== VERIFYING CATALOG IMAGES ===\n');

  // 1. Categories
  const { data: categories, error: catErr } = await supabase
    .from('categories')
    .select('id, name, slug, parent_id, image_url')
    .order('name');

  if (catErr) throw catErr;

  const totalCategories = categories.length;
  const l2Categories = categories.filter(c => c.parent_id === null);
  const l3Categories = categories.filter(c => c.parent_id !== null);
  const categoriesWithImage = categories.filter(c => !!c.image_url);
  const categoriesMissing = categories.filter(c => !c.image_url);

  console.log(`Total Categories: ${totalCategories}`);
  console.log(`  - L2 Categories: ${l2Categories.length}`);
  console.log(`  - L3 Categories: ${l3Categories.length}`);
  console.log(`  - With Image:    ${categoriesWithImage.length}`);
  console.log(`  - Missing Image: ${categoriesMissing.length}`);
  if (categoriesMissing.length > 0) {
    console.log('Missing categories:', categoriesMissing.map(c => `${c.name} (${c.slug})`).join(', '));
  }

  // 2. Products
  // Fetch all products with pagination
  let allProducts = [];
  let from = 0;
  const step = 1000;
  while (true) {
    const { data: prods, error: pErr } = await supabase
      .from('products')
      .select('id, name, slug, images, attributes')
      .range(from, from + step - 1);
    if (pErr) throw pErr;
    allProducts.push(...prods);
    if (prods.length < step) break;
    from += step;
  }

  const demoProducts = allProducts.filter(p => p.attributes && p.attributes.demo === true);
  const nonDemoProducts = allProducts.filter(p => !p.attributes || p.attributes.demo !== true);
  const demoWithImages = demoProducts.filter(p => Array.isArray(p.images) && p.images.length > 0);
  const demoMissing = demoProducts.filter(p => !Array.isArray(p.images) || p.images.length === 0);

  console.log(`\nTotal Products: ${allProducts.length}`);
  console.log(`  - Demo Products:     ${demoProducts.length}`);
  console.log(`  - Non-Demo Products: ${nonDemoProducts.length}`);
  console.log(`  - Demo With Images:  ${demoWithImages.length}`);
  console.log(`  - Demo Missing:      ${demoMissing.length}`);
  if (demoMissing.length > 0) {
    console.log('Missing demo products:', demoMissing.map(p => `${p.name} (${p.slug})`).join(', '));
  }

  // 3. Sample 10 random categories and 10 random demo products
  console.log('\n=== TESTING 10 RANDOM CATEGORIES (Full & Thumb) ===');
  const sampleCats = categoriesWithImage.sort(() => 0.5 - Math.random()).slice(0, 10);
  for (const cat of sampleCats) {
    const fullUrl = cat.image_url;
    const thumbUrl = fullUrl.replace(/(\.webp|\.jpg|\.jpeg|\.png)$/i, '-thumb$1');
    const fullRes = await checkUrl(fullUrl);
    const thumbRes = await checkUrl(thumbUrl);

    console.log(`Category: "${cat.name}"`);
    console.log(`  Full:  ${fullRes.statusCode} (${fullRes.contentType}) CORS: ${fullRes.cors || 'none'} | Cache: ${fullRes.cacheControl}`);
    console.log(`  Thumb: ${thumbRes.statusCode} (${thumbRes.contentType}) CORS: ${thumbRes.cors || 'none'} | Cache: ${thumbRes.cacheControl}`);
  }

  console.log('\n=== TESTING 10 RANDOM DEMO PRODUCTS (Full & Thumb) ===');
  const sampleProds = demoWithImages.sort(() => 0.5 - Math.random()).slice(0, 10);
  for (const prod of sampleProds) {
    const fullUrl = prod.images[0];
    const thumbUrl = fullUrl.replace(/(\.webp|\.jpg|\.jpeg|\.png)$/i, '-thumb$1');
    const secondUrl = prod.images[1] || null;
    const fullRes = await checkUrl(fullUrl);
    const thumbRes = await checkUrl(thumbUrl);

    console.log(`Product: "${prod.name}" (Images: ${prod.images.length})`);
    console.log(`  Img 1:  ${fullRes.statusCode} (${fullRes.contentType}) Cache: ${fullRes.cacheControl}`);
    console.log(`  Thumb:  ${thumbRes.statusCode} (${thumbRes.contentType}) Cache: ${thumbRes.cacheControl}`);
    if (secondUrl) {
      const secondRes = await checkUrl(secondUrl);
      console.log(`  Img 2:  ${secondRes.statusCode} (${secondRes.contentType})`);
    }
  }

  // 4. Test CORS specifically with Origin header
  console.log('\n=== TESTING CORS HEADERS ON R2 ===');
  const testUrl = sampleCats[0].image_url;
  const corsTest = await new Promise((resolve) => {
    const req = https.request(testUrl, {
      method: 'GET',
      headers: {
        'Origin': 'http://localhost:8081',
        'Access-Control-Request-Method': 'GET'
      }
    }, (res) => {
      resolve({
        statusCode: res.statusCode,
        allowOrigin: res.headers['access-control-allow-origin'],
        vary: res.headers['vary']
      });
    });
    req.on('error', (err) => resolve({ error: err.message }));
    req.end();
  });
  console.log(`CORS Test for Origin: http://localhost:8081 -> Status: ${corsTest.statusCode}, Access-Control-Allow-Origin: ${corsTest.allowOrigin}`);
}

verify().catch(console.error);
