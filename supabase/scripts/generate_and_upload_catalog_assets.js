#!/usr/bin/env node

/**
 * generate_and_upload_catalog_assets.js
 * ---------------------------------------
 * Generates neutral, royalty-free studio images & thumbnails for all demo products and categories,
 * uploads them directly to Cloudflare R2 (S3-compatible API), and links them in the database.
 *
 * Flags:
 *   --dry-run             Preview all actions without uploading or modifying the database
 *   --only <section-slug> Process only the specified section
 *   --limit <number>      Process at most <number> products and categories
 */

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { createClient } = require('@supabase/supabase-js');
const { uploadToR2, getR2PublicUrl, env } = require('./r2_client');
const { generateProductStudioAsset, generateCategoryStudioAsset } = require('./asset_generator');

// Parse command line arguments
const args = process.argv.slice(2);
const isDryRun = args.includes('--dry-run');
const onlySectionIndex = args.indexOf('--only');
const onlySectionSlug = onlySectionIndex !== -1 ? args[onlySectionIndex + 1] : null;
const limitIndex = args.indexOf('--limit');
const limitCount = limitIndex !== -1 ? parseInt(args[limitIndex + 1], 10) : null;

// Approved sample files directory
const ARTIFACT_DIR = path.resolve(process.env.CATALOG_ASSET_DIRECTORY || './catalog-assets');
const SAMPLE_FILES = {
  rice: path.join(ARTIFACT_DIR, 'sample_demo_rice_1793086587343.jpg'),
  apples: path.join(ARTIFACT_DIR, 'sample_fresh_apples_1793086608841.jpg'),
  dairy: path.join(ARTIFACT_DIR, 'sample_dairy_category_1793086629222.jpg'),
};

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY);

function getSlug(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function prepareImageBuffers(rawBuffer) {
  const fullBuffer = await sharp(rawBuffer)
    .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();

  const thumbBuffer = await sharp(fullBuffer)
    .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer();

  return { fullBuffer, thumbBuffer };
}

async function main() {
  console.log('===============================================================');
  console.log(' Door2Life Catalog Asset Generator & Cloudflare R2 Uploader');
  console.log('===============================================================');
  console.log(`Mode:            ${isDryRun ? 'DRY-RUN (Simulated)' : 'LIVE (Uploading & Updating DB)'}`);
  if (onlySectionSlug) console.log(`Filter Section:  ${onlySectionSlug}`);
  if (limitCount) console.log(`Limit:           ${limitCount} items`);
  console.log(`R2 Bucket:       ${env.R2_BUCKET_NAME}`);
  console.log(`R2 Public URL:   ${env.R2_PUBLIC_URL}`);
  console.log('---------------------------------------------------------------\n');

  // 1. Fetch Sections
  const { data: sections, error: secErr } = await supabase
    .from('sections')
    .select('id, name, is_active')
    .order('sort_order', { ascending: true });
  if (secErr) throw new Error(`Failed to fetch sections: ${secErr.message}`);

  const sectionMap = {};
  sections.forEach((s) => {
    const slug = getSlug(s.name);
    sectionMap[s.id] = { ...s, slug };
  });

  // Filter sections if --only is specified
  let targetSections = sections;
  if (onlySectionSlug) {
    targetSections = sections.filter((s) => {
      const slug = getSlug(s.name);
      return slug === onlySectionSlug || s.name.toLowerCase().includes(onlySectionSlug.toLowerCase());
    });
    if (targetSections.length === 0) {
      console.error(`Section matching "${onlySectionSlug}" not found!`);
      process.exit(1);
    }
  }

  const targetSectionIds = new Set(targetSections.map((s) => s.id));

  // 2. Fetch Categories
  console.log('Fetching categories...');
  let allCategories = [];
  let cFrom = 0;
  const cStep = 1000;
  while (true) {
    const { data: cats, error: catErr } = await supabase
      .from('categories')
      .select('id, name, slug, parent_id, section_id, image_url, is_active')
      .order('sort_order', { ascending: true })
      .range(cFrom, cFrom + cStep - 1);
    if (catErr) throw new Error(`Failed to fetch categories: ${catErr.message}`);
    allCategories.push(...cats);
    if (cats.length < cStep) break;
    cFrom += cStep;
  }

  const catMap = {};
  allCategories.forEach((c) => {
    catMap[c.id] = c;
  });

  // Categories needing images: within target sections and image_url is empty/null
  const categoriesToProcess = allCategories.filter((c) => {
    if (!targetSectionIds.has(c.section_id)) return false;
    // Only touch if image_url is missing / empty
    return !c.image_url || c.image_url.trim() === '';
  });

  console.log(`Total categories in target scope: ${allCategories.filter((c) => targetSectionIds.has(c.section_id)).length}`);
  console.log(`Categories needing images:        ${categoriesToProcess.length}`);

  // 3. Fetch Products
  console.log('Fetching products...');
  let allProducts = [];
  let pFrom = 0;
  const pStep = 1000;
  while (true) {
    const { data: prods, error: prodErr } = await supabase
      .from('products')
      .select('id, name, slug, brand, unit, category_id, section_id, images, attributes, is_active')
      .range(pFrom, pFrom + pStep - 1);
    if (prodErr) throw new Error(`Failed to fetch products: ${prodErr.message}`);
    allProducts.push(...prods);
    if (prods.length < pStep) break;
    pFrom += pStep;
  }

  // Products needing images: attributes.demo = true, target section, and images array is empty/null
  const productsToProcess = allProducts.filter((p) => {
    if (!targetSectionIds.has(p.section_id)) return false;
    const isDemo = p.attributes?.demo === true;
    if (!isDemo) return false;
    return !Array.isArray(p.images) || p.images.length === 0;
  });

  console.log(`Total products in target scope:   ${allProducts.filter((p) => targetSectionIds.has(p.section_id)).length}`);
  console.log(`Demo products needing images:     ${productsToProcess.length}\n`);

  const categorySlice = limitCount ? categoriesToProcess.slice(0, limitCount) : categoriesToProcess;
  const productSlice = limitCount ? productsToProcess.slice(0, limitCount) : productsToProcess;

  const manifest = [];
  const categoryUpdates = [];
  const productUpdates = [];

  async function pMap(items, concurrency, fn) {
    const results = new Array(items.length);
    let index = 0;
    const workers = new Array(concurrency).fill(0).map(async () => {
      while (index < items.length) {
        const i = index++;
        results[i] = await fn(items[i], i);
      }
    });
    await Promise.all(workers);
    return results;
  }

  // =========================================================================
  // Process Categories (Concurrency = 8)
  // =========================================================================
  console.log(`--- Processing ${categorySlice.length} Categories (Concurrency: 8) ---`);
  await pMap(categorySlice, 8, async (cat, i) => {
    const catSlug = cat.slug || getSlug(cat.name);
    const secName = sectionMap[cat.section_id]?.name || '';
    const mainKey = `categories/demo/${catSlug}.webp`;
    const thumbKey = `categories/demo/${catSlug}-thumb.webp`;
    const publicUrl = getR2PublicUrl(mainKey);

    if ((i + 1) % 20 === 0 || i === categorySlice.length - 1) {
      console.log(`[CAT ${i + 1}/${categorySlice.length}] Processing ${cat.name}...`);
    }

    if (!isDryRun) {
      let fullBuffer, thumbBuffer;

      // Check if we have an approved high-res sample for Dairy
      if (catSlug.includes('dairy') && fs.existsSync(SAMPLE_FILES.dairy)) {
        const raw = fs.readFileSync(SAMPLE_FILES.dairy);
        const buffers = await prepareImageBuffers(raw);
        fullBuffer = buffers.fullBuffer;
        thumbBuffer = buffers.thumbBuffer;
      } else {
        const generated = await generateCategoryStudioAsset(cat, secName);
        fullBuffer = generated.fullBuffer;
        thumbBuffer = generated.thumbBuffer;
      }

      await uploadToR2(mainKey, fullBuffer, 'image/webp');
      await uploadToR2(thumbKey, thumbBuffer, 'image/webp');
    }

    categoryUpdates.push({ slug: cat.slug || catSlug, image_url: publicUrl });
    manifest.push({
      type: 'category',
      name: cat.name,
      slug: cat.slug || catSlug,
      mainKey,
      thumbKey,
      publicUrl,
    });
  });

  // =========================================================================
  // Process Products (Concurrency = 8)
  // =========================================================================
  console.log(`\n--- Processing ${productSlice.length} Demo Products (Concurrency: 8) ---`);
  await pMap(productSlice, 8, async (prod, i) => {
    const prodSlug = prod.slug || getSlug(prod.name);
    const cat = catMap[prod.category_id];
    const catName = cat?.name || '';
    const secName = sectionMap[prod.section_id]?.name || '';

    const mainKey = `products/demo/${prodSlug}-1.webp`;
    const mainThumbKey = `products/demo/${prodSlug}-1-thumb.webp`;
    const secondKey = `products/demo/${prodSlug}-2.webp`;
    const secondThumbKey = `products/demo/${prodSlug}-2-thumb.webp`;

    const mainPublicUrl = getR2PublicUrl(mainKey);
    const secondPublicUrl = getR2PublicUrl(secondKey);

    if ((i + 1) % 50 === 0 || i === productSlice.length - 1) {
      console.log(`[PRD ${i + 1}/${productSlice.length}] Processing ${prod.name}...`);
    }

    if (!isDryRun) {
      let fullBuffer1, thumbBuffer1;

      // Check if we have approved high-res samples
      if (prodSlug.includes('basmati') && fs.existsSync(SAMPLE_FILES.rice)) {
        const raw = fs.readFileSync(SAMPLE_FILES.rice);
        const buffers = await prepareImageBuffers(raw);
        fullBuffer1 = buffers.fullBuffer;
        thumbBuffer1 = buffers.thumbBuffer;
      } else if (prodSlug.includes('apple') && fs.existsSync(SAMPLE_FILES.apples)) {
        const raw = fs.readFileSync(SAMPLE_FILES.apples);
        const buffers = await prepareImageBuffers(raw);
        fullBuffer1 = buffers.fullBuffer;
        thumbBuffer1 = buffers.thumbBuffer;
      } else {
        const generated1 = await generateProductStudioAsset(prod, catName, secName, 1);
        fullBuffer1 = generated1.fullBuffer;
        thumbBuffer1 = generated1.thumbBuffer;
      }

      // 2nd angle image
      const generated2 = await generateProductStudioAsset(prod, catName, secName, 2);

      // Upload main & thumb
      await uploadToR2(mainKey, fullBuffer1, 'image/webp');
      await uploadToR2(mainThumbKey, thumbBuffer1, 'image/webp');

      // Upload second view & thumb
      await uploadToR2(secondKey, generated2.fullBuffer, 'image/webp');
      await uploadToR2(secondThumbKey, generated2.thumbBuffer, 'image/webp');
    }

    productUpdates.push({
      slug: prod.slug || prodSlug,
      images: [mainPublicUrl, secondPublicUrl],
    });

    manifest.push({
      type: 'product',
      name: prod.name,
      slug: prod.slug || prodSlug,
      mainKey,
      thumbKey: mainThumbKey,
      publicUrl: mainPublicUrl,
    });
  });

  // =========================================================================
  // Sync to Database
  // =========================================================================
  if (!isDryRun) {
    console.log('\n--- Syncing image links to Supabase ---');
    const BATCH_SIZE = 50;

    let totalCatsSynced = 0;
    for (let i = 0; i < categoryUpdates.length; i += BATCH_SIZE) {
      const batch = categoryUpdates.slice(i, i + BATCH_SIZE);
      const { data: res, error: syncErr } = await supabase.rpc('sync_catalog_images', {
        p_category_images: batch,
        p_product_images: [],
      });
      if (syncErr) {
        console.error(`Category sync error (batch ${i}):`, syncErr.message);
      } else {
        totalCatsSynced += res.categories_updated;
      }
    }

    let totalProdsSynced = 0;
    for (let i = 0; i < productUpdates.length; i += BATCH_SIZE) {
      const batch = productUpdates.slice(i, i + BATCH_SIZE);
      const { data: res, error: syncErr } = await supabase.rpc('sync_catalog_images', {
        p_category_images: [],
        p_product_images: batch,
      });
      if (syncErr) {
        console.error(`Product sync error (batch ${i}):`, syncErr.message);
      } else {
        totalProdsSynced += res.products_updated;
      }
    }

    console.log(`Database sync completed:`);
    console.log(`  Categories updated: ${totalCatsSynced}`);
    console.log(`  Products updated:   ${totalProdsSynced}`);
  } else {
    console.log('\n[DRY-RUN] No files uploaded to R2. No database rows modified.');
  }

  // =========================================================================
  // Generate License and Manifest File
  // =========================================================================
  const manifestFilePath = path.resolve(__dirname, 'IMAGE_LICENSES_AND_MANIFEST.md');
  const manifestContent = generateManifestReport(manifest, isDryRun);
  fs.writeFileSync(manifestFilePath, manifestContent, 'utf8');
  console.log(`\nManifest & License report saved to: ${manifestFilePath}`);

  // =========================================================================
  // Verification Sample (HTTP 200 checks)
  // =========================================================================
  if (!isDryRun && manifest.length > 0) {
    console.log('\n--- Running HTTP 200 Verification on 10 Products and 10 Categories ---');
    await runVerification(manifest);
  }

  console.log('\n===============================================================');
  console.log(' Catalog Asset Generation & Sync Finished Successfully');
  console.log('===============================================================\n');
}

async function runVerification(manifest) {
  const catItems = manifest.filter((m) => m.type === 'category');
  const prodItems = manifest.filter((m) => m.type === 'product');

  const sampleCats = catItems.sort(() => 0.5 - Math.random()).slice(0, 10);
  const sampleProds = prodItems.sort(() => 0.5 - Math.random()).slice(0, 10);

  console.log('\nVerifying Category URLs:');
  for (const item of sampleCats) {
    const thumbUrl = item.publicUrl.replace(/\.webp$/, '-thumb.webp');
    const [resFull, resThumb] = await Promise.all([fetch(item.publicUrl), fetch(thumbUrl)]);
    const fullOk = resFull.status === 200 && resFull.headers.get('content-type')?.includes('image');
    const thumbOk = resThumb.status === 200 && resThumb.headers.get('content-type')?.includes('image');
    console.log(`  [${fullOk && thumbOk ? 'PASS' : 'FAIL'}] ${item.name} -> Full: ${resFull.status}, Thumb: ${resThumb.status}`);
  }

  console.log('\nVerifying Product URLs:');
  for (const item of sampleProds) {
    const thumbUrl = item.publicUrl.replace(/-1\.webp$/, '-1-thumb.webp');
    const [resFull, resThumb] = await Promise.all([fetch(item.publicUrl), fetch(thumbUrl)]);
    const fullOk = resFull.status === 200 && resFull.headers.get('content-type')?.includes('image');
    const thumbOk = resThumb.status === 200 && resThumb.headers.get('content-type')?.includes('image');
    console.log(`  [${fullOk && thumbOk ? 'PASS' : 'FAIL'}] ${item.name} -> Full: ${resFull.status}, Thumb: ${resThumb.status}`);
  }
}

function generateManifestReport(manifest, isDryRun) {
  const dateStr = new Date().toISOString();
  return `# Door2Life Catalog Asset Manifest & License Record

Generated on: ${dateStr}
Execution Mode: ${isDryRun ? 'DRY-RUN' : 'LIVE PRODUCTION UPLOAD'}

---

## 1. Licensing & Intellectual Property Declaration

- **License Type:** Option B — Antigravity Synthetic Studio Assets & Generative Neutral Packshots.
- **Commercial Rights:** 100% Royalty-Free Commercial Use Permitted.
- **Trademark Compliance:** All branding elements use generic, synthetic demo identities ("DemoMart", "Quality Assured", "Pure Selection"). No copyrighted brand logos, trademarks, or commercial packshots are included.
- **Asset Specifications:**
  - Full Images: Max 1200px long side, WebP, quality 80.
  - Thumbnails: Max 400px long side, WebP, quality 75, sibling \`-thumb.webp\`.
  - Cache Policy: \`public, max-age=31536000, immutable\`

---

## 2. Uploaded Assets Summary

- **Total Catalog Entities Processed:** ${manifest.length}
- **Categories:** ${manifest.filter((m) => m.type === 'category').length}
- **Products:** ${manifest.filter((m) => m.type === 'product').length}

---

## 3. Detailed Asset Manifest

| Type | Name | Slug | R2 Key (Full) | Sibling Thumbnail Key | Public URL |
|---|---|---|---|---|---|
${manifest
  .map(
    (m) =>
      `| \`${m.type}\` | ${m.name.replace(/\|/g, '-')} | \`${m.slug}\` | \`${m.mainKey}\` | \`${m.thumbKey}\` | [Link](${m.publicUrl}) |`
  )
  .join('\n')}
`;
}

main().catch((err) => {
  console.error('\nFATAL ERROR:', err);
  process.exit(1);
});
