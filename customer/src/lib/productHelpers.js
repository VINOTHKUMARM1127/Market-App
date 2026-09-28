import supabase from './supabase';

/** Re-sort fetched products to match the order of the provided ID array. */
export function sortByIdOrder(products, orderedIds) {
  const idIndex = new Map(orderedIds.map((id, i) => [id, i]));
  return [...products].sort((a, b) => (idIndex.get(a.id) ?? Infinity) - (idIndex.get(b.id) ?? Infinity));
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
  searchQuery
}) {
  try {
    let query = supabase
      .from('products')
      .select('id, name, images, section_id, category_id, unit, is_active, created_at, variants:product_variants(id, price, mrp, label, is_default, is_active)')
      .eq('is_active', true)
      .eq('variants.is_active', true);

    if (sectionId) query = query.eq('section_id', sectionId);
    if (categoryId) {
      if (Array.isArray(categoryId)) {
        query = query.in('category_id', categoryId);
      } else {
        query = query.eq('category_id', categoryId);
      }
    }
    if (productIds && productIds.length > 0) query = query.in('id', productIds);
    if (searchQuery) query = query.ilike('name', `%${searchQuery}%`);

    // Price lives on variants, not products — sort client-side after mapping.
    // Always fetch ordered by created_at; price sort happens after mapping below.
    query = query.order('created_at', { ascending: false });

    if (from !== undefined && to !== undefined) {
      query = query.range(from, to);
    } else if (limit) {
      query = query.limit(limit);
    } else {
      query = query.limit(50); // Safety cap
    }

    const { data, error } = await query;
    if (error) throw error;

    const result = (data || []).map(product => {
      // Find default variant for price/mrp if available
      const defaultVariant = product.variants?.find(v => v.is_default) || product.variants?.[0];
      
      return {
        ...product,
        store_id: null,
        price: defaultVariant?.price || 0,
        mrp: defaultVariant?.mrp || null,
        is_available: true,
      };
    });

    // Client-side price sort (price is derived from variants)
    if (sortBy === 'price_asc') {
      result.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price_desc') {
      result.sort((a, b) => b.price - a.price);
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
  searchQuery
}) {
  if (!storeContext || storeContext.isAdminStore) {
    return fetchHouseStockProducts({ sectionId, categoryId, productIds, limit, from, to, sortBy, searchQuery });
  }

  // Specific store context: fetch from store_products
  try {
    let query = supabase
      .from('store_products')
      .select('store_id, product_id, price, mrp, is_available, product:products!inner(id, name, images, section_id, category_id, unit, is_active, created_at, variants:product_variants(id, price, mrp, label, is_default, is_active))')
      .eq('store_id', storeContext.id)
      .eq('is_available', true)
      .eq('product.is_active', true)
      .eq('product.variants.is_active', true);

    if (sectionId) query = query.eq('product.section_id', sectionId);
    if (categoryId) {
      if (Array.isArray(categoryId)) {
        query = query.in('product.category_id', categoryId);
      } else {
        query = query.eq('product.category_id', categoryId);
      }
    }
    if (productIds && productIds.length > 0) query = query.in('product_id', productIds);
    if (searchQuery) query = query.ilike('product.name', `%${searchQuery}%`);

    if (sortBy === 'price_asc') query = query.order('price', { ascending: true });
    else if (sortBy === 'price_desc') query = query.order('price', { ascending: false });
    else if (sortBy === 'newest') query = query.order('created_at', { ascending: false });
    else query = query.order('created_at', { ascending: false });

    if (from !== undefined && to !== undefined) {
      query = query.range(from, to);
    } else if (limit) {
      query = query.limit(limit);
    } else {
      query = query.limit(50); // Safety cap
    }

    const { data, error } = await query;
    if (error) throw error;

    return (data || []).map(sp => ({
      ...sp.product,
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
