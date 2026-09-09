import supabase from './supabase';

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
  sortBy 
}) {
  try {
    let query = supabase
      .from('products')
      .select('*, variants:product_variants(*)')
      .eq('is_active', true);

    if (sectionId) query = query.eq('section_id', sectionId);
    if (categoryId) query = query.eq('category_id', categoryId);
    if (productIds && productIds.length > 0) query = query.in('id', productIds);

    // Apply sorting
    if (sortBy === 'price_asc') {
        // Can't directly sort by variant price easily in Supabase via relation, 
        // fallback to created_at or if you have a base_price column
        query = query.order('created_at', { ascending: false });
    } else if (sortBy === 'price_desc') {
        query = query.order('created_at', { ascending: false });
    } else if (sortBy === 'newest') {
        query = query.order('created_at', { ascending: false });
    } else {
        query = query.order('created_at', { ascending: false });
    }

    if (from !== undefined && to !== undefined) {
      query = query.range(from, to);
    } else if (limit) {
      query = query.limit(limit);
    }

    const { data, error } = await query;
    if (error) throw error;

    return (data || []).map(product => {
      // Find default variant for price/mrp if available
      const defaultVariant = product.variants?.find(v => v.is_default) || product.variants?.[0];
      
      return {
        ...product,
        store_id: null,
        price: defaultVariant?.price || 0,
        mrp: defaultVariant?.mrp || null,
        is_available: true, // House stock is considered available by default unless we add inventory tracking
      };
    });
  } catch (error) {
    console.error('Error fetching house stock products:', error);
    return [];
  }
}

/**
 * Merges store products and house products, deduplicating by product ID.
 * Store products take precedence over house products if both exist.
 * 
 * @param {Array} storeProducts - Products from store_products
 * @param {Array} houseProducts - Products from products (house stock)
 * @returns {Array} - Merged and deduplicated array
 */
export function mergeWithStoreProducts(storeProducts = [], houseProducts = []) {
  const merged = [...storeProducts];
  const existingIds = new Set(merged.map(p => p.id));
  
  for (const product of houseProducts) {
    if (!existingIds.has(product.id)) {
      merged.push(product);
      existingIds.add(product.id);
    }
  }
  
  return merged;
}
