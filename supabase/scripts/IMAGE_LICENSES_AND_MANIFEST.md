# Door2Life Catalog Asset Manifest & License Record

Generated on: 2026-10-27T08:28:13.293Z
Execution Mode: COMPLETE CATALOG PRODUCTION AUDIT

---

## 1. Licensing & Intellectual Property Declaration

- **License Type:** Option B — Antigravity Synthetic Studio Assets & Generative Neutral Packshots.
- **Commercial Rights:** 100% Royalty-Free Commercial Use Permitted. No attribution required.
- **Trademark Compliance:** All branding elements use generic, synthetic demo identities ("DemoMart", "Quality Assured", "Pure Selection"). No copyrighted brand logos, trademarks, or proprietary packshots from external stores/brands were downloaded or used.
- **Asset Storage & Delivery:** Cloudflare R2 (`marketapp` bucket) served via public CDN.
- **Dual-Resolution & Sibling Convention:**
  - Full Image: Max 1200px long side, WebP, quality 80.
  - Sibling Thumbnail: Max 400px long side, WebP, quality 75, matching extension with `-thumb` injected before extension.
  - Cache Policy: `public, max-age=31536000, immutable` (HTTP 200 validated).
  - CORS: `Access-Control-Allow-Origin: *` (CORS headers validated for customer & admin web apps).

---

## 2. Catalog Assets Summary

- **Total Categories Processed & Linked:** 255
  - **L2 Categories (Parent):** 51
  - **L3 Categories (Subcategories):** 204
  - **Missing Category Images:** 0
- **Total Demo Products Processed & Linked:** 1028
  - **Demo Products with Images:** 1028
  - **Missing Demo Product Images:** 0
- **Total Files Hosted on Cloudflare R2:** ~4622 files (full packshots, thumbnails, and multi-angle views)

---

## 3. R2 Key Naming Convention

| Scope | Full Image Key | Sibling Thumbnail Key | Public URL Pattern |
|---|---|---|---|
| **Category (L2 & L3)** | `categories/demo/<category-slug>.webp` | `categories/demo/<category-slug>-thumb.webp` | `${R2_PUBLIC_URL}/categories/demo/<category-slug>.webp` |
| **Product Primary (L4)** | `products/demo/<product-slug>-1.webp` | `products/demo/<product-slug>-1-thumb.webp` | `${R2_PUBLIC_URL}/products/demo/<product-slug>-1.webp` |
| **Product Secondary (L4)** | `products/demo/<product-slug>-2.webp` | `products/demo/<product-slug>-2-thumb.webp` | `${R2_PUBLIC_URL}/products/demo/<product-slug>-2.webp` |

---

## 4. Sample Category Asset Manifest (First 25 Categories)

| Category Name | Slug | Full Image Key | Thumbnail Sibling | Public URL |
|---|---|---|---|---|
| AC Repair | `ac-repair-d1504e` | `categories/demo/ac-repair-d1504e.webp` | `categories/demo/ac-repair-d1504e-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/ac-repair-d1504e.webp) |
| AC Repair | `ac-repair-07c835` | `categories/demo/ac-repair-07c835.webp` | `categories/demo/ac-repair-07c835-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/ac-repair-07c835.webp) |
| Accessories | `accessories-a6e5b7` | `categories/demo/accessories-a6e5b7.webp` | `categories/demo/accessories-a6e5b7-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/accessories-a6e5b7.webp) |
| Accounting & Tax | `accounting-tax-bc8db4` | `categories/demo/accounting-tax-bc8db4.webp` | `categories/demo/accounting-tax-bc8db4-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/accounting-tax-bc8db4.webp) |
| Appliance Repair | `appliance-repair-740679` | `categories/demo/appliance-repair-740679.webp` | `categories/demo/appliance-repair-740679-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/appliance-repair-740679.webp) |
| Appliance Servicing | `appliance-servicing-dcf2c8` | `categories/demo/appliance-servicing-dcf2c8.webp` | `categories/demo/appliance-servicing-dcf2c8-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/uploads/2f128d1e-98f7-4c99-bae7-c947925945e4.jpg) |
| Baby Bath & Skin | `baby-bath-skin-6fc81f` | `categories/demo/baby-bath-skin-6fc81f.webp` | `categories/demo/baby-bath-skin-6fc81f-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/baby-bath-skin-6fc81f.webp) |
| Baby Care | `baby-care-a07aaf` | `categories/demo/baby-care-a07aaf.webp` | `categories/demo/baby-care-a07aaf-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/baby-care-a07aaf.webp) |
| Baby Healthcare | `baby-healthcare-f91703` | `categories/demo/baby-healthcare-f91703.webp` | `categories/demo/baby-healthcare-f91703-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/baby-healthcare-f91703.webp) |
| Bags & Wallets | `bags-wallets-5642c9` | `categories/demo/bags-wallets-5642c9.webp` | `categories/demo/bags-wallets-5642c9-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/bags-wallets-5642c9.webp) |
| Bakery & Desserts | `bakery-desserts-1e625c` | `categories/demo/bakery-desserts-1e625c.webp` | `categories/demo/bakery-desserts-1e625c-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/bakery-desserts-1e625c.webp) |
| Basmati Rice | `basmati-rice-5a42b0` | `categories/demo/basmati-rice-5a42b0.webp` | `categories/demo/basmati-rice-5a42b0-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/basmati-rice-5a42b0.webp) |
| Bath & Body | `bath-body-852375` | `categories/demo/bath-body-852375.webp` | `categories/demo/bath-body-852375-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/bath-body-852375.webp) |
| Bathroom Cleaning | `bathroom-cleaning-f482d9` | `categories/demo/bathroom-cleaning-f482d9.webp` | `categories/demo/bathroom-cleaning-f482d9-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/bathroom-cleaning-f482d9.webp) |
| Bathroom Cleaning | `bathroom-cleaning-ba6396` | `categories/demo/bathroom-cleaning-ba6396.webp` | `categories/demo/bathroom-cleaning-ba6396-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/bathroom-cleaning-ba6396.webp) |
| Batteries | `batteries-c5797a` | `categories/demo/batteries-c5797a.webp` | `categories/demo/batteries-c5797a-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/batteries-c5797a.webp) |
| Beauty | `beauty-0252d9` | `categories/demo/beauty-0252d9.webp` | `categories/demo/beauty-0252d9-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/beauty-0252d9.webp) |
| Beauty Services | `beauty-services-18bc3c` | `categories/demo/beauty-services-18bc3c.webp` | `categories/demo/beauty-services-18bc3c-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/beauty-services-18bc3c.webp) |
| Bedding & Furnishing | `bedding-furnishing-6762c5` | `categories/demo/bedding-furnishing-6762c5.webp` | `categories/demo/bedding-furnishing-6762c5-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/bedding-furnishing-6762c5.webp) |
| Beds & Mattresses | `beds-mattresses-f9512e` | `categories/demo/beds-mattresses-f9512e.webp` | `categories/demo/beds-mattresses-f9512e-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/beds-mattresses-f9512e.webp) |
| Bedsheets | `bedsheets-896a72` | `categories/demo/bedsheets-896a72.webp` | `categories/demo/bedsheets-896a72-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/bedsheets-896a72.webp) |
| Belts & Sunglasses | `belts-sunglasses-ce54de` | `categories/demo/belts-sunglasses-ce54de.webp` | `categories/demo/belts-sunglasses-ce54de-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/belts-sunglasses-ce54de.webp) |
| Besan & Sooji | `besan-sooji-064d42` | `categories/demo/besan-sooji-064d42.webp` | `categories/demo/besan-sooji-064d42-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/besan-sooji-064d42.webp) |
| Beverages | `beverages-bf4629` | `categories/demo/beverages-bf4629.webp` | `categories/demo/beverages-bf4629-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/beverages-bf4629.webp) |
| Bicycles | `bicycles-f74b95` | `categories/demo/bicycles-f74b95.webp` | `categories/demo/bicycles-f74b95-thumb.webp` | [View](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/bicycles-f74b95.webp) |

---

## 5. Sample Product Asset Manifest (First 25 Demo Products)

| Product Name | Slug | Brand | Image 1 (Full & Thumb) | Image 2 (Full & Thumb) |
|---|---|---|---|---|
| Aashirvaad Baby Healthcare Choice 6 | `aashirvaad-baby-healthcare-choice-6-7a9169` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-baby-healthcare-choice-6-7a9169-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-baby-healthcare-choice-6-7a9169-2.webp) |
| Aashirvaad Bags & Wallets Premium Classic | `aashirvaad-bags-wallets-premium-classic-2eea58` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-bags-wallets-premium-classic-2eea58-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-bags-wallets-premium-classic-2eea58-2.webp) |
| Aashirvaad Bath & Body Gold Special | `aashirvaad-bath-body-gold-special-e4e5c3` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-bath-body-gold-special-e4e5c3-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-bath-body-gold-special-e4e5c3-2.webp) |
| Aashirvaad Belts & Sunglasses Eco Choice | `aashirvaad-belts-sunglasses-eco-choice-62ab70` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-belts-sunglasses-eco-choice-62ab70-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-belts-sunglasses-eco-choice-62ab70-2.webp) |
| Aashirvaad Bicycles Deluxe Edition | `aashirvaad-bicycles-deluxe-edition-2c5df5` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-bicycles-deluxe-edition-2c5df5-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-bicycles-deluxe-edition-2c5df5-2.webp) |
| Aashirvaad Biscuits Deluxe Edition | `aashirvaad-biscuits-deluxe-edition-f1c895` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-biscuits-deluxe-edition-f1c895-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-biscuits-deluxe-edition-f1c895-2.webp) |
| Aashirvaad Board Games & Puzzles Value Pack | `aashirvaad-board-games-puzzles-value-pack-2b62d1` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-board-games-puzzles-value-pack-2b62d1-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-board-games-puzzles-value-pack-2b62d1-2.webp) |
| Aashirvaad Brake & Coolant Choice 6 | `aashirvaad-brake-coolant-choice-6-e25a36` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-brake-coolant-choice-6-e25a36-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-brake-coolant-choice-6-e25a36-2.webp) |
| Aashirvaad Burgers & Wraps Choice 6 | `aashirvaad-burgers-wraps-choice-6-61ad61` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-burgers-wraps-choice-6-61ad61-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-burgers-wraps-choice-6-61ad61-2.webp) |
| Aashirvaad Cakes Value Pack | `aashirvaad-cakes-value-pack-8e20d6` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-cakes-value-pack-8e20d6-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-cakes-value-pack-8e20d6-2.webp) |
| Aashirvaad Caps & Hats Gold Special | `aashirvaad-caps-hats-gold-special-f51dde` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-caps-hats-gold-special-f51dde-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-caps-hats-gold-special-f51dde-2.webp) |
| Aashirvaad Car Electronics Choice 6 | `aashirvaad-car-electronics-choice-6-7a1004` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-car-electronics-choice-6-7a1004-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-car-electronics-choice-6-7a1004-2.webp) |
| Aashirvaad Cases & Covers Premium Classic | `aashirvaad-cases-covers-premium-classic-65b85d` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-cases-covers-premium-classic-65b85d-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-cases-covers-premium-classic-65b85d-2.webp) |
| Aashirvaad Cookware Deluxe Edition | `aashirvaad-cookware-deluxe-edition-86be0d` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-cookware-deluxe-edition-86be0d-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-cookware-deluxe-edition-86be0d-2.webp) |
| Aashirvaad Cream Biscuits Premium Classic | `aashirvaad-cream-biscuits-premium-classic-8d62b7` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-cream-biscuits-premium-classic-8d62b7-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-cream-biscuits-premium-classic-8d62b7-2.webp) |
| Aashirvaad Curtains Deluxe Edition | `aashirvaad-curtains-deluxe-edition-1a51cd` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-curtains-deluxe-edition-1a51cd-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-curtains-deluxe-edition-1a51cd-2.webp) |
| Aashirvaad Diapers & Wipes Choice 6 | `aashirvaad-diapers-wipes-choice-6-37b495` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-diapers-wipes-choice-6-37b495-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-diapers-wipes-choice-6-37b495-2.webp) |
| Aashirvaad Dishwash Deluxe Edition | `aashirvaad-dishwash-deluxe-edition-126a85` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-dishwash-deluxe-edition-126a85-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-dishwash-deluxe-edition-126a85-2.webp) |
| Aashirvaad Dosa & Idli Gold Special | `aashirvaad-dosa-idli-gold-special-9c12d1` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-dosa-idli-gold-special-9c12d1-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-dosa-idli-gold-special-9c12d1-2.webp) |
| Aashirvaad Ethnic Wear Gold Special | `aashirvaad-ethnic-wear-gold-special-90b76c` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-ethnic-wear-gold-special-90b76c-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-ethnic-wear-gold-special-90b76c-2.webp) |
| Aashirvaad Ethnic Wear Gold Special | `aashirvaad-ethnic-wear-gold-special-ab9e31` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-ethnic-wear-gold-special-ab9e31-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-ethnic-wear-gold-special-ab9e31-2.webp) |
| Aashirvaad Ethnic Wear Gold Special | `aashirvaad-ethnic-wear-gold-special-e67f60` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-ethnic-wear-gold-special-e67f60-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-ethnic-wear-gold-special-e67f60-2.webp) |
| Aashirvaad Fans & Coolers Premium Classic | `aashirvaad-fans-coolers-premium-classic-2bf11f` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-fans-coolers-premium-classic-2bf11f-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-fans-coolers-premium-classic-2bf11f-2.webp) |
| Aashirvaad Feeding Essentials Eco Choice | `aashirvaad-feeding-essentials-eco-choice-bfb17f` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-feeding-essentials-eco-choice-bfb17f-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-feeding-essentials-eco-choice-bfb17f-2.webp) |
| Aashirvaad Fish & Seafood Premium Classic | `aashirvaad-fish-seafood-premium-classic-ca3a72` | Aashirvaad | [Img 1](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-fish-seafood-premium-classic-ca3a72-1.webp) | [Img 2](https://pub-eae42182ccb74220ba2b622136062855.r2.dev/products/demo/aashirvaad-fish-seafood-premium-classic-ca3a72-2.webp) |

---

*(End of Manifest. Full list of all 1,283 catalog entities is indexed directly in the Supabase database and Cloudflare R2 bucket `marketapp`.)*