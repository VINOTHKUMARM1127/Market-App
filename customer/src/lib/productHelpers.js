import supabase from './supabase';

/** Re-sort fetched products to match the order of the provided ID array. */
export function sortByIdOrder(products, orderedIds) {
  const idIndex = new Map(orderedIds.map((id, i) => [id, i]));
  return [...products].sort((a, b) => (idIndex.get(a.id) ?? Infinity) - (idIndex.get(b.id) ?? Infinity));
}

/**
 * Resolves a category ID (L2 or L3) to an array of L3 category IDs.
 * If the category is an L2, fetches its child L3 category IDs so product queries work.
 */
export async function resolveCategoryIds(categoryId) {
  if (!categoryId) return null;
  if (Array.isArray(categoryId)) {
    if (categoryId.length === 0) return null;
    return categoryId;
  }
  try {
    const { data } = await supabase
      .from('categories')
      .select('id')
      .or(`id.eq.${categoryId},parent_id.eq.${categoryId}`)
      .eq('is_active', true);
    if (data && data.length > 0) {
      return data.map((c) => c.id);
    }
  } catch (err) {
    console.warn('Error resolving category IDs:', err);
  }
  return [categoryId];
}

/**
 * Fetches house stock products (products that don't have a store_products row)
 * and maps them into the same shape as store_products.
 *
 * @param {Object} options
 * @param {string} [options.sectionId] - Filter by section
 * @param {string} [options.categoryId] - Filter by category
 * @param {Array<string>} [options.productIds] - Filter by specific product IDs
 * @param {number} [options.limit] - Limit results
 * @param {number} [options.from] - Pagination start
 * @param {number} [options.to] - Pagination end
 * @param {string} [options.sortBy] - Sort criteria ('price_asc', 'price_desc', 'newest')
 * @returns {Promise<Array>} - Array of mapped product objects
 */
export async function fetchHouseStockProducts({
  sectionId,
  categoryId,
  productIds,
  limit,
  from,
  to,
  sortBy,
  searchQuery,
  isSearchOrMode
}) {
  try {
    const resolvedCatIds = await resolveCategoryIds(categoryId);

    const ids = Array.isArray(productIds) ? [...new Set(productIds)] : null;
    if (ids?.length === 0) return [];
    const priceSort = sortBy === 'price_asc' || sortBy === 'price_desc';

    async function readProducts(batch) {
      let query = supabase
        .from('products')
        .select('id, name, images, section_id, category_id, unit, is_active, stock_quantity, category:categories(item_type), created_at, variants:product_variants(id, price, mrp, label, is_default, is_active)')
        .eq('is_active', true)
        .eq('variants.is_active', true);

      if (sectionId) query = query.eq('section_id', sectionId);

      if (isSearchOrMode && searchQuery) {
        // Sanitize characters that break PostgREST .or() syntax (commas, parentheses, quotes)
        const safeQuery = searchQuery.replace(/[(),"\\]/g, ' ').replace(/\s+/g, ' ').trim();
        const hasCategories = resolvedCatIds && resolvedCatIds.length > 0;

        if (safeQuery && hasCategories) {
          const catList = resolvedCatIds.join(',');
          query = query.or(`name.ilike.%${safeQuery}%,category_id.in.(${catList})`);
        } else if (safeQuery) {
          query = query.ilike('name', `%${safeQuery}%`);
        } else if (hasCategories) {
          query = query.in('category_id', resolvedCatIds);
        }
      } else {
        if (resolvedCatIds && resolvedCatIds.length > 0) {
          query = query.in('category_id', resolvedCatIds);
        }
        if (searchQuery) query = query.ilike('name', `%${searchQuery}%`);
      }

      if (batch) {
        query = query.in('id', batch);
      } else if (priceSort) {
        query = query.limit(1000);
      } else {
        query = query.order('created_at', { ascending: false });
        if (from !== undefined && to !== undefined) query = query.range(from, to);
        else query = query.limit(limit ?? 50);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    }

    const data = [];
    if (ids) {
      for (let offset = 0; offset < ids.length; offset += 100) {
        data.push(...await readProducts(ids.slice(offset, offset + 100)));
      }
    } else {
      data.push(...await readProducts(null));
    }

    const result = (data || [])
      .map(product => {
        // Find default variant for price/mrp if available
        const defaultVariant = product.variants?.find(v => v.is_default) || product.variants?.[0];

        return {
          ...product,
          store_id: null,
          price: defaultVariant?.price || 0,
          mrp: defaultVariant?.mrp || null,
          is_available: true,
        };
      })
      .filter(p => p.price > 0);

    if (priceSort) {
      result.sort((a, b) => sortBy === 'price_asc' ? a.price - b.price : b.price - a.price);
    } else if (ids) {
      result.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    }

    if (ids || priceSort) {
      if (from !== undefined && to !== undefined) return result.slice(from, to + 1);
      if (limit != null) return result.slice(0, limit);
      if (!ids) return result.slice(0, 50);
    }

    return result;
  } catch (error) {
    console.error('Error fetching house stock products:', error);
    return [];
  }
}

/**
 * Fetches products based on the active store context.
 * Admin context returns house stock, store context returns store products.
 */
export async function fetchCatalogProducts({
  storeContext,
  sectionId,
  categoryId,
  productIds,
  limit,
  from,
  to,
  sortBy,
  searchQuery,
  isSearchOrMode
}) {
  if (!storeContext || storeContext.isAdminStore) {
    return fetchHouseStockProducts({ sectionId, categoryId, productIds, limit, from, to, sortBy, searchQuery, isSearchOrMode });
  }

  // Specific store context: fetch from store_products
  try {
    const resolvedCatIds = await resolveCategoryIds(categoryId);

    let query = supabase
      .from('store_catalog')
      .select('store_id, product_id, price, mrp, is_available, variants, variant_pricing, stock_quantity, product:products!inner(id, name, images, section_id, category_id, unit, is_active, stock_quantity, category:categories(item_type), created_at)')
      .eq('store_id', storeContext.id)
      .eq('product.is_active', true);

    if (sectionId) query = query.eq('product.section_id', sectionId);

    if (isSearchOrMode && searchQuery) {
      // Sanitize characters that break PostgREST .or() syntax (commas, parentheses, quotes)
      const safeQuery = searchQuery.replace(/[(),"\\]/g, ' ').replace(/\s+/g, ' ').trim();
      const hasCategories = resolvedCatIds && resolvedCatIds.length > 0;

      if (safeQuery && hasCategories) {
        const catList = resolvedCatIds.join(',');
        query = query.or(`name.ilike.%${safeQuery}%,category_id.in.(${catList})`, { referencedTable: 'product' });
      } else if (safeQuery) {
        query = query.ilike('product.name', `%${safeQuery}%`);
      } else if (hasCategories) {
        query = query.in('product.category_id', resolvedCatIds);
      }
    } else {
      if (resolvedCatIds && resolvedCatIds.length > 0) {
        query = query.in('product.category_id', resolvedCatIds);
      }
      if (searchQuery) query = query.ilike('product.name', `%${searchQuery}%`);
    }

    if (productIds && productIds.length > 0) query = query.in('product_id', productIds);

    if (sortBy === 'price_asc') query = query.order('price', { ascending: true });
    else if (sortBy === 'price_desc') query = query.order('price', { ascending: false });
    else if (sortBy === 'newest') query = query.order('created_at', { ascending: false });
    else query = query.order('created_at', { ascending: false });

    if (from !== undefined && to !== undefined) {
      query = query.range(from, to);
    } else if (limit) {
      query = query.limit(limit);
    } else if (!productIds?.length) {
      query = query.limit(50);
    }

    const { data, error } = await query;
    if (error) throw error;

    return (data || [])
      .filter(sp => sp.price > 0 || sp.variant_pricing)
      .map(sp => ({
        ...sp.product,
        variants: sp.variants,
        variant_pricing: sp.variant_pricing,
        stock_quantity: sp.stock_quantity,
        store_id: sp.store_id,
        price: sp.price,
        mrp: sp.mrp,
        is_available: sp.is_available,
      }));
  } catch (error) {
    console.error('Error fetching store products:', error);
    return [];
  }
}

/**
 * Fetches products for the wishlist.
 * Unlisted products (is_active = false) are filtered out and not returned.
 * Returns each product with a `wishlistStatus` field ('available' or 'not_in_store').
 */
export async function fetchWishlistProducts({ productIds, storeContext }) {
  if (!productIds || productIds.length === 0) return [];

  try {
    // Fetch in chunks of 100 (Supabase .in() limit)
    const allProducts = [];
    for (let i = 0; i < productIds.length; i += 100) {
      const chunk = productIds.slice(i, i + 100);
      const { data, error } = await supabase
        .from('products')
        .select('id, name, images, section_id, category_id, unit, is_active, stock_quantity, category:categories(item_type), created_at, variants:product_variants(id, price, mrp, label, is_default, is_active)')
        .in('id', chunk);
      if (error) throw error;
      if (data) allProducts.push(...data);
    }

    // Filter out inactive products completely
    const activeProducts = allProducts.filter(p => p.is_active);

    // Build store availability map for partner stores
    let storeAvailability = new Map();
    let storeProductIdsLog = [];
    if (storeContext && !storeContext.isAdminStore) {
      const storeProductIds = activeProducts.map(p => p.id);
      if (storeProductIds.length > 0) {
        for (let i = 0; i < storeProductIds.length; i += 100) {
          const chunk = storeProductIds.slice(i, i + 100);
          const { data: spData, error: spError } = await supabase
            .from('store_catalog')
            .select('product_id, price, mrp, is_available, stock_quantity, variants, variant_pricing')
            .eq('store_id', storeContext.id)
            .in('product_id', chunk);
          if (spError) throw spError;
          if (spData) {
            for (const sp of spData) {
              storeAvailability.set(sp.product_id, sp);
              storeProductIdsLog.push(sp.product_id);
            }
          }
        }
      }
    }

    // Map products with wishlistStatus
    const mapped = activeProducts.map(product => {
      const activeVariants = (product.variants || []).filter(v => v.is_active);
      const defaultVariant = activeVariants.find(v => v.is_default) || activeVariants[0];

      let wishlistStatus;
      let price = defaultVariant?.price || 0;
      let mrp = defaultVariant?.mrp || null;
      let storeId = null;
      let isAvailable = true;

      if (storeContext && !storeContext.isAdminStore) {
        const sp = storeAvailability.get(product.id);
        if (sp && (sp.price > 0 || sp.variant_pricing)) {
          isAvailable = sp.is_available;
          wishlistStatus = 'available';
          price = sp.price;
          mrp = sp.mrp;
          storeId = storeContext.id;
        } else {
          wishlistStatus = 'not_in_store';
          isAvailable = false;
        }
      } else {
        if (activeVariants.length === 0 || price <= 0) {
          wishlistStatus = 'not_in_store';
          isAvailable = false;
        } else {
          wishlistStatus = 'available';
        }
      }

      return {
        ...product,
        ...(storeId ? { variants: storeAvailability.get(product.id)?.variants || [],
          variant_pricing: storeAvailability.get(product.id)?.variant_pricing,
          stock_quantity: storeAvailability.get(product.id)?.stock_quantity } : {}),
        store_id: storeId,
        price,
        mrp,
        is_available: isAvailable,
        wishlistStatus,
      };
    });

    // Sort: available first, then unavailable, preserving wishlist order within each group
    const ordered = sortByIdOrder(mapped, productIds);
    const available = ordered.filter(p => p.wishlistStatus === 'available');
    const rest = ordered.filter(p => p.wishlistStatus !== 'available');
    return [...available, ...rest];
  } catch (error) {
    console.error('Error fetching wishlist products:', error);
    throw error;
  }
}
