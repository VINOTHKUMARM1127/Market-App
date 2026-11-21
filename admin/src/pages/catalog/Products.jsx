import { Fragment, useState, useEffect, useMemo, useCallback } from 'react';
import supabase from '../../lib/supabase';
import { uploadImages, deleteImages } from '../../lib/cloudflare';
import { useToast } from '../../components/ui/Toast';
import Pagination from '../../components/ui/Pagination';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import {
  Package, Plus, Pencil, Trash2, Loader2, ToggleLeft, ToggleRight,
  Search, Filter, ChevronRight, AlertCircle, RefreshCw
} from 'lucide-react';
import ImageDropzone from '../../components/ui/ImageDropzone';
import ProductVariantsManager from './ProductVariantsManager';
import { SectionBadge } from '../../components/shared/StatusBadge';

export default function Products() {
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);

  // Filter options state
  const [groups, setGroups] = useState([]);
  const [sections, setSections] = useState([]);
  const [categories, setCategories] = useState([]);

  // Active filters
  const [groupFilter, setGroupFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [subcategoryFilter, setSubcategoryFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(''); // '' | 'active' | 'inactive'
  const [itemTypeFilter, setItemTypeFilter] = useState(''); // '' | physical | weighted | menu | service | vehicle_inquiry

  // Pagination
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const pageSize = 20;

  // Modal / Form state
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [newFiles, setNewFiles] = useState([]);
  const [form, setForm] = useState({
    name: '',
    description: '',
    category_id: '',
    unit: '',
    mrp: '',
    price: '',
    brand: '',
    sku: '',
    discount_price: '',
    stock_quantity: '0',
    is_featured: false,
    images: [],
    is_active: true,
  });

  // Track item_type of currently selected category in form
  const selectedCategory = useMemo(() => {
    return categories.find((c) => c.id === form.category_id);
  }, [categories, form.category_id]);

  const currentItemType = selectedCategory?.item_type || 'physical';

  // ── Bootstrap Filter Metadata ──────────────────────────────
  const loadMetadata = useCallback(async () => {
    try {
      const [grpRes, secRes, catRes] = await Promise.all([
        supabase.from('section_groups').select('id, name').order('sort_order'),
        supabase.from('sections').select('id, name, group_id, theme_color').order('sort_order'),
        supabase.from('categories').select('id, name, section_id, parent_id, item_type').order('sort_order'),
      ]);

      if (grpRes.error) throw grpRes.error;
      if (secRes.error) throw secRes.error;
      if (catRes.error) throw catRes.error;

      setGroups(grpRes.data || []);
      setSections(secRes.data || []);
      setCategories(catRes.data || []);
    } catch (err) {
      console.error('Failed to load catalog metadata:', err);
      toast.error('Failed to load filter options');
    }
  }, [toast]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  // ── Fetch Products with Multi-Level Filters ─────────────────
  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      let query = supabase
        .from('products')
        .select(`
          *,
          section:sections(id, name, theme_color, group:section_groups(id, name)),
          category:categories(id, name, item_type, parent:categories!categories_parent_id_fkey(id, name)),
          variants:product_variants(*)
        `, { count: 'exact' })
        .order('created_at', { ascending: false });

      // Search filter
      if (searchQuery.trim()) {
        const clean = searchQuery.trim().replace(/[,()'"&|:!*]/g, ' ');
        query = query.ilike('name', `%${clean}%`);
      }

      // Status filter
      if (statusFilter === 'active') {
        query = query.eq('is_active', true);
      } else if (statusFilter === 'inactive') {
        query = query.eq('is_active', false);
      }

      // Group filter (via section's group_id)
      if (groupFilter) {
        const matchingSectionIds = sections
          .filter((s) => s.group_id === groupFilter)
          .map((s) => s.id);
        if (matchingSectionIds.length > 0) {
          query = query.in('section_id', matchingSectionIds);
        } else {
          query = query.eq('section_id', '00000000-0000-0000-0000-000000000000'); // No match
        }
      }

      // Section filter
      if (sectionFilter) {
        query = query.eq('section_id', sectionFilter);
      }

      // Subcategory filter (most specific)
      if (subcategoryFilter) {
        query = query.eq('category_id', subcategoryFilter);
      } else if (categoryFilter) {
        // Top-level category: include category and its children
        const childIds = categories
          .filter((c) => c.parent_id === categoryFilter)
          .map((c) => c.id);
        const allCatIds = [categoryFilter, ...childIds];
        query = query.in('category_id', allCatIds);
      }

      // Item type filter
      if (itemTypeFilter) {
        const matchingCatIds = categories
          .filter((c) => c.item_type === itemTypeFilter)
          .map((c) => c.id);
        if (matchingCatIds.length > 0) {
          query = query.in('category_id', matchingCatIds);
        } else {
          query = query.eq('category_id', '00000000-0000-0000-0000-000000000000');
        }
      }

      // Pagination
      const from = (page - 1) * pageSize;
      query = query.range(from, from + pageSize - 1);

      const { data, count, error } = await query;
      if (error) throw error;

      setProducts(data || []);
      setTotalCount(count || 0);
    } catch (err) {
      console.error('Failed to fetch products:', err);
      setFetchError(err.message || 'Error fetching products');
      toast.error(err.message || 'Error fetching products');
    } finally {
      setLoading(false);
    }
  }, [
    searchQuery, statusFilter, groupFilter, sectionFilter,
    categoryFilter, subcategoryFilter, itemTypeFilter, page,
    sections, categories, toast
  ]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Filter options cascades
  const availableSections = useMemo(() => {
    if (!groupFilter) return sections;
    return sections.filter((s) => s.group_id === groupFilter);
  }, [sections, groupFilter]);

  const availableCategories = useMemo(() => {
    if (!sectionFilter) return categories.filter((c) => !c.parent_id);
    return categories.filter((c) => c.section_id === sectionFilter && !c.parent_id);
  }, [categories, sectionFilter]);

  const availableSubcategories = useMemo(() => {
    if (!categoryFilter) return [];
    return categories.filter((c) => c.parent_id === categoryFilter);
  }, [categories, categoryFilter]);

  // Set of category IDs that have children (cannot assign products to these!)
  const parentCategoryIds = useMemo(() => {
    const set = new Set();
    categories.forEach((c) => {
      if (c.parent_id) set.add(c.parent_id);
    });
    return set;
  }, [categories]);

  // ── Form & Modal Helpers ────────────────────────────────────
  function openCreate() {
    setEditing(null);
    setForm({
      name: '',
      description: '',
      category_id: '',
      unit: '',
      mrp: '',
      price: '',
      brand: '',
      sku: '',
      discount_price: '',
      stock_quantity: '0',
      is_featured: false,
      images: [],
      is_active: true,
    });
    setNewFiles([]);
    setShowModal(true);
  }

  function openEdit(product) {
    setEditing(product);
    setForm({
      name: product.name,
      description: product.description || '',
      category_id: product.category_id || '',
      unit: product.unit || '',
      mrp: product.mrp ?? '',
      price: product.price ?? product.default_price ?? '',
      brand: product.brand || '',
      sku: product.sku || '',
      discount_price: product.discount_price ?? '',
      stock_quantity: product.stock_quantity !== undefined ? String(product.stock_quantity) : '0',
      is_featured: !!product.is_featured,
      images: product.images || [],
      is_active: product.is_active ?? true,
    });
    setNewFiles([]);
    setShowModal(true);
  }

  function handleCategoryChange(newCatId) {
    const newCat = categories.find((c) => c.id === newCatId);
    if (!newCat) return;

    // Warn if changing item_type will invalidate price/unit fields
    const prevType = currentItemType;
    const nextType = newCat.item_type || 'physical';

    if (
      (form.price || form.unit || form.mrp) &&
      prevType !== nextType &&
      (nextType === 'service' || prevType === 'service')
    ) {
      if (
        !window.confirm(
          `Changing category to "${newCat.name}" (${nextType}) may clear or alter your pricing fields. Proceed?`
        )
      ) {
        return;
      }
      if (nextType === 'service') {
        setForm((prev) => ({ ...prev, category_id: newCatId, price: '', mrp: '', unit: '' }));
        return;
      }
    }

    setForm((prev) => ({ ...prev, category_id: newCatId }));
  }

  async function saveProduct(e) {
    e.preventDefault();
    if (!form.name.trim()) return toast.error('Product name is required');
    if (!form.category_id) return toast.error('Category is required');

    // Ensure category is a leaf category
    if (parentCategoryIds.has(form.category_id)) {
      return toast.error('Cannot assign product to a parent category. Please select a leaf subcategory.');
    }

    const priceNum = form.price !== '' ? parseFloat(form.price) : null;
    const mrpNum = form.mrp !== '' ? parseFloat(form.mrp) : null;
    const discountNum = form.discount_price !== '' ? parseFloat(form.discount_price) : null;
    const stockNum = parseInt(form.stock_quantity, 10) || 0;

    if (priceNum !== null && priceNum < 0) return toast.error('Price cannot be negative');
    if (mrpNum !== null && mrpNum < 0) return toast.error('MRP cannot be negative');
    if (mrpNum !== null && priceNum !== null && mrpNum < priceNum) {
      return toast.error('MRP cannot be less than selling price');
    }
    if (discountNum !== null && priceNum !== null && discountNum > priceNum) {
      return toast.error('Discount price cannot be greater than regular price');
    }
    if (stockNum < 0) return toast.error('Stock quantity cannot be negative');

    setSaving(true);
    try {
      let images = [...form.images];
      if (newFiles.length > 0) {
        const urls = await uploadImages(newFiles);
        images = [...images, ...urls.filter(Boolean)];
      }

      if (editing) {
        // Update master product
        const { error: updErr } = await supabase
          .from('products')
          .update({
            name: form.name.trim(),
            description: form.description?.trim() || null,
            category_id: form.category_id,
            section_id: selectedCategory?.section_id,
            images,
            unit: form.unit?.trim() || null,
            brand: form.brand?.trim() || null,
            sku: form.sku?.trim() || null,
            price: priceNum,
            mrp: mrpNum,
            discount_price: discountNum,
            stock_quantity: stockNum,
            is_featured: form.is_featured,
            is_active: form.is_active,
          })
          .eq('id', editing.id);

        if (updErr) throw updErr;
        toast.success('Product updated successfully');
      } else {
        // Atomic product + variant creation via RPC
        const { data: res, error: rpcErr } = await supabase.rpc('admin_create_product', {
          p_name: form.name.trim(),
          p_description: form.description?.trim() || null,
          p_images: images,
          p_category_id: form.category_id,
          p_unit: form.unit?.trim() || null,
          p_price: priceNum,
          p_mrp: mrpNum,
          p_variant_label: form.unit?.trim() || 'Standard',
          p_is_active: form.is_active,
        });

        if (rpcErr) throw rpcErr;

        if (res?.id) {
          await supabase.from('products').update({
            brand: form.brand?.trim() || null,
            sku: form.sku?.trim() || null,
            discount_price: discountNum,
            stock_quantity: stockNum,
            is_featured: form.is_featured,
          }).eq('id', res.id);
        }

        toast.success(`Product "${res?.name || form.name}" created successfully`);
      }

      setShowModal(false);
      fetchProducts();
    } catch (err) {
      console.error('Save product failed:', err);
      toast.error(err.message || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  }

  // Merged single toggle for Active / Inactive
  async function toggleActive(product) {
    const newActive = !product.is_active;
    try {
      const { error } = await supabase
        .from('products')
        .update({ is_active: newActive })
        .eq('id', product.id);

      if (error) throw error;
      toast.success(newActive ? 'Product activated' : 'Product deactivated');
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, is_active: newActive } : p))
      );
    } catch (err) {
      toast.error(err.message || 'Failed to update status');
    }
  }

  async function deleteProduct(product) {
    if (!window.confirm(`Delete product "${product.name}"?`)) return;

    try {
      const { error } = await supabase.from('products').delete().eq('id', product.id);
      if (error) {
        if (error.code === '23503' || error.message?.includes('violates foreign key')) {
          if (
            window.confirm(
              'This product has past order history and cannot be permanently deleted. Would you like to deactivate it instead?'
            )
          ) {
            await toggleActive(product);
          }
          return;
        }
        throw error;
      }

      if (product.images?.length > 0) {
        deleteImages(product.images);
      }
      toast.success(`"${product.name}" deleted`);
      fetchProducts();
    } catch (err) {
      toast.error(err.message || 'Failed to delete product');
    }
  }

  function removeImage(idx) {
    setForm((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== idx),
    }));
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Master Products</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage catalog items, variants, and hierarchy assignments
          </p>
        </div>
        <button onClick={openCreate} className="btn-primary shrink-0 flex items-center gap-2">
          <Plus size={16} /> Add Product
        </button>
      </div>

      {/* Filter Bar (Group > Section > Category > Subcategory, Search, Status, Item Type) */}
      <div className="glass-card p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
          <Filter size={14} /> Catalog Filters
        </div>

        {/* Row 1: Search & Status & Item Type */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
              placeholder="Search product name..."
              className="input pl-9 text-xs"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="select text-xs"
          >
            <option value="">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>

          <select
            value={itemTypeFilter}
            onChange={(e) => { setItemTypeFilter(e.target.value); setPage(1); }}
            className="select text-xs"
          >
            <option value="">All Item Types</option>
            <option value="physical">Physical Goods</option>
            <option value="weighted">Weighted / Meat</option>
            <option value="menu">Menu / Food</option>
            <option value="service">Services</option>
            <option value="vehicle_inquiry">Vehicle Inquiry</option>
          </select>

          <select
            value={groupFilter}
            onChange={(e) => {
              setGroupFilter(e.target.value);
              setSectionFilter('');
              setCategoryFilter('');
              setSubcategoryFilter('');
              setPage(1);
            }}
            className="select text-xs"
          >
            <option value="">All Groups</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </div>

        {/* Row 2: Cascading Section > Category > Subcategory */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <select
            value={sectionFilter}
            onChange={(e) => {
              setSectionFilter(e.target.value);
              setCategoryFilter('');
              setSubcategoryFilter('');
              setPage(1);
            }}
            className="select text-xs"
          >
            <option value="">All Sections</option>
            {availableSections.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setSubcategoryFilter('');
              setPage(1);
            }}
            className="select text-xs"
          >
            <option value="">All Categories</option>
            {availableCategories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            value={subcategoryFilter}
            onChange={(e) => { setSubcategoryFilter(e.target.value); setPage(1); }}
            disabled={!categoryFilter || availableSubcategories.length === 0}
            className="select text-xs disabled:opacity-50"
          >
            <option value="">All Subcategories</option>
            {availableSubcategories.map((sc) => (
              <option key={sc.id} value={sc.id}>{sc.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Fetch Error Display */}
      {fetchError && (
        <div className="p-4 bg-danger-50 border border-danger-200 rounded-xl flex items-center justify-between text-danger-700 text-sm">
          <div className="flex items-center gap-2">
            <AlertCircle size={18} />
            <span>{fetchError}</span>
          </div>
          <button onClick={fetchProducts} className="btn-secondary btn-sm flex items-center gap-1">
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {/* Products Table */}
      <div className="glass-card overflow-hidden">
        {loading ? (
          <SkeletonTable columns={8} rows={6} />
        ) : products.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No products found"
            description={
              searchQuery || sectionFilter || categoryFilter || statusFilter || itemTypeFilter
                ? 'Try adjusting your filters or search term.'
                : 'Create your first product to get started.'
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Image</th>
                    <th>Name</th>
                    <th>Breadcrumb</th>
                    <th>Type</th>
                    <th>Unit / Sizes</th>
                    <th>Price Range</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => {
                    const activeVariants = (p.variants || []).filter((v) => v.is_active);
                    const defaultVariant = activeVariants.find((v) => v.is_default) || activeVariants[0];

                    // Breadcrumb generation
                    const groupName = p.section?.group?.name;
                    const sectionName = p.section?.name;
                    const parentCatName = p.category?.parent?.name;
                    const catName = p.category?.name;

                    // Display price logic
                    let priceDisplay = (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                        ⚠️ No Active Price
                      </span>
                    );
                    if (p.category?.item_type === 'service') {
                      priceDisplay = <span className="badge badge-info">Service Req</span>;
                    } else if (activeVariants.length > 1) {
                      const min = Math.min(...activeVariants.map((v) => v.price));
                      const max = Math.max(...activeVariants.map((v) => v.price));
                      priceDisplay = (
                        <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                          {activeVariants.length} sizes · ₹{min}–₹{max}
                        </span>
                      );
                    } else if (activeVariants.length === 1) {
                      priceDisplay = (
                        <span className="font-semibold text-slate-800 text-sm">
                          ₹{activeVariants[0].price}
                          {activeVariants[0].mrp && activeVariants[0].mrp > activeVariants[0].price && (
                            <span className="text-xs line-through text-slate-400 ml-1.5 font-normal">
                              ₹{activeVariants[0].mrp}
                            </span>
                          )}
                        </span>
                      );
                    } else if (p.default_price || p.price) {
                      priceDisplay = <span className="font-semibold text-slate-800 text-sm">₹{p.default_price || p.price}</span>;
                    }

                    return (
                      <tr key={p.id}>
                        {/* Image */}
                        <td>
                          {p.images?.[0] ? (
                            <img
                              src={p.images[0]}
                              alt=""
                              className="w-11 h-11 rounded-lg object-cover border border-slate-200"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center border border-slate-200">
                              <Package size={18} className="text-slate-400" />
                            </div>
                          )}
                        </td>

                        {/* Name */}
                        <td>
                          <p className="text-sm font-semibold text-slate-800">{p.name}</p>
                          {p.description && (
                            <p className="text-xs text-slate-400 line-clamp-1 max-w-[200px]">{p.description}</p>
                          )}
                        </td>

                        {/* Breadcrumb Column */}
                        <td>
                          <div className="flex items-center gap-1 text-xs text-slate-500 flex-wrap">
                            {groupName && <span className="text-slate-400">{groupName}</span>}
                            {groupName && <ChevronRight size={10} className="text-slate-300" />}
                            {sectionName && (
                              <SectionBadge section={p.section} />
                            )}
                            {(parentCatName || catName) && <ChevronRight size={10} className="text-slate-300" />}
                            {parentCatName && <span className="text-slate-500">{parentCatName}</span>}
                            {parentCatName && <ChevronRight size={10} className="text-slate-300" />}
                            {catName && <span className="font-medium text-slate-700">{catName}</span>}
                          </div>
                        </td>

                        {/* Item Type Badge */}
                        <td>
                          <span className="badge badge-neutral capitalize text-[11px]">
                            {p.category?.item_type || 'physical'}
                          </span>
                        </td>

                        {/* Unit / Sizes */}
                        <td className="text-xs text-slate-600">
                          {activeVariants.length > 0
                            ? (defaultVariant?.label || `${activeVariants.length} variants`)
                            : (p.unit || '-')}
                        </td>

                        {/* Price Range */}
                        <td>{priceDisplay}</td>

                        {/* Status (Merged Single Active Toggle) */}
                        <td>
                          <button
                            onClick={() => toggleActive(p)}
                            className="btn-ghost btn-sm p-1 flex items-center gap-1.5"
                            title={p.is_active ? 'Click to deactivate' : 'Click to activate'}
                          >
                            {p.is_active ? (
                              <>
                                <ToggleRight size={20} className="text-success-500" />
                                <span className="text-xs font-semibold text-success-600">Active</span>
                              </>
                            ) : (
                              <>
                                <ToggleLeft size={20} className="text-slate-400" />
                                <span className="text-xs font-medium text-slate-400">Inactive</span>
                              </>
                            )}
                          </button>
                        </td>

                        {/* Actions */}
                        <td className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => openEdit(p)}
                              className="btn-ghost btn-sm p-1.5 text-brand-600"
                              title="Edit product"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              onClick={() => deleteProduct(p)}
                              className="btn-ghost btn-sm p-1.5 text-danger-500"
                              title="Delete product"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between">
              <p className="text-xs text-slate-500">
                Showing {products.length} of {totalCount} products
              </p>
              <Pagination
                currentPage={page}
                totalPages={Math.ceil(totalCount / pageSize)}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </div>

      {/* Product Create / Edit Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editing ? `Edit: ${editing.name}` : 'Add Master Product'}
        size="lg"
      >
        <form onSubmit={saveProduct} className="space-y-4">
          {/* Row 1: Name */}
          <div>
            <label className="input-label">Product Name *</label>
            <input
              className="input"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Sona Masoori Rice, Mens Slim Fit Shirt"
            />
          </div>

          {/* Row 2: Indented Category Tree Picker (Blocks selecting categories that have children) */}
          <div>
            <label className="input-label">
              Category Assignment * <span className="text-xs font-normal text-slate-400">(Must select a leaf category)</span>
            </label>
            <select
              required
              className="select"
              value={form.category_id}
              onChange={(e) => handleCategoryChange(e.target.value)}
            >
              <option value="" disabled>Select a leaf category...</option>
              {sections.filter(sec => sec.name !== 'Services').map((sec) => {
                const secCats = categories.filter((c) => c.section_id === sec.id && !c.parent_id && c.item_type !== 'service');
                if (secCats.length === 0) return null;

                return (
                  <optgroup key={sec.id} label={`Section: ${sec.name}`}>
                    {secCats.map((cat) => {
                      const children = categories.filter((c) => c.parent_id === cat.id && c.item_type !== 'service');
                      const hasChildren = children.length > 0;

                      return (
                        <Fragment key={cat.id}>
                          {/* Top-level category */}
                          <option
                            value={cat.id}
                            disabled={hasChildren}
                            className={hasChildren ? 'text-slate-400 font-semibold' : 'text-slate-800'}
                          >
                            {hasChildren ? `📁 ${cat.name} (has subcategories)` : `📄 ${cat.name} [${cat.item_type}]`}
                          </option>

                          {/* Subcategories */}
                          {children.map((sub) => (
                            <option key={sub.id} value={sub.id} disabled={categories.some((cat) => cat.parent_id === sub.id)} className="pl-6 text-slate-700">
                              &nbsp;&nbsp;&nbsp;&nbsp;└─ 📄 {sub.name} [{sub.item_type}]
                            </option>
                          ))}
                        </Fragment>
                      );
                    })}
                  </optgroup>
                );
              })}
            </select>
            {selectedCategory && (
              <p className="mt-1 text-xs text-brand-600 font-medium flex items-center gap-1">
                <span>Selected Item Type:</span>
                <span className="badge badge-info uppercase text-[10px]">{currentItemType}</span>
              </p>
            )}
          </div>

          {/* Row 3: Description */}
          <div>
            <label className="input-label">Description</label>
            <textarea
              className="input min-h-[75px]"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Product details, specs, or service scope..."
            />
          </div>

          {/* Row 4: Dynamic Fields Changing with item_type */}
          {currentItemType === 'service' ? (
            <div className="p-4 bg-sky-50 border border-sky-200 rounded-xl space-y-1">
              <p className="text-xs font-bold text-sky-800 uppercase tracking-wide">Service Category Listing</p>
              <p className="text-xs text-sky-700">
                This item is categorized as a <strong>Service</strong>. Customers request services via the inquiry form, so standard cart pricing and pack size are disabled.
              </p>
            </div>
          ) : !editing ? (
            <div className="space-y-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">
                Initial Variant & Pricing ({currentItemType})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="input-label text-xs">
                    {currentItemType === 'weighted'
                      ? 'Weight / Cut Label *'
                      : currentItemType === 'menu'
                      ? 'Portion Label *'
                      : 'Pack / Unit Label *'}
                  </label>
                  <input
                    className="input text-xs"
                    required
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    placeholder={
                      currentItemType === 'weighted'
                        ? 'e.g. 500g, 1 kg, Curry Cut'
                        : currentItemType === 'menu'
                        ? 'e.g. Regular, Half, Full'
                        : 'e.g. 1 Pack, 500ml, XL'
                    }
                  />
                </div>

                <div>
                  <label className="input-label text-xs">Selling Price (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    className="input text-xs"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    placeholder="100.00"
                  />
                </div>

                <div>
                  <label className="input-label text-xs">MRP (₹, Optional)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="input text-xs"
                    value={form.mrp}
                    onChange={(e) => setForm({ ...form, mrp: e.target.value })}
                    placeholder="Leave empty if none"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="input-label">Unit / Label</label>
                <input
                  className="input"
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  placeholder="e.g. 1 Pack, 500g"
                />
              </div>
              <div>
                <label className="input-label">Selling Price (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  placeholder="100.00"
                />
              </div>
            </div>
          )}

          {/* Additional Product Catalog Fields */}
          <div className="p-4 bg-slate-50/60 border border-slate-200/80 rounded-xl space-y-3">
            <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">
              Product Specifications & Inventory
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="input-label text-xs">Brand</label>
                <input
                  className="input text-xs"
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  placeholder="e.g. Tata, Aashirvaad, Samsung"
                />
              </div>
              <div>
                <label className="input-label text-xs">SKU</label>
                <input
                  className="input text-xs"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  placeholder="e.g. PRD-102030"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="input-label text-xs">Discount Price (₹, Optional)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input text-xs"
                  value={form.discount_price}
                  onChange={(e) => setForm({ ...form, discount_price: e.target.value })}
                  placeholder="Special discounted price"
                />
              </div>
              <div>
                <label className="input-label text-xs">Stock Quantity *</label>
                <input
                  type="number"
                  min="0"
                  required
                  className="input text-xs"
                  value={form.stock_quantity}
                  onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })}
                  placeholder="Available inventory count"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  id="form_is_active"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="w-4 h-4 rounded text-brand-600 border-slate-300 focus:ring-brand-500"
                />
                <span className="text-xs font-medium text-slate-700">
                  Active (visible to customers)
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  id="form_is_featured"
                  checked={form.is_featured}
                  onChange={(e) => setForm({ ...form, is_featured: e.target.checked })}
                  className="w-4 h-4 rounded text-amber-500 border-slate-300 focus:ring-amber-500"
                />
                <span className="text-xs font-medium text-slate-700">
                  ⭐ Featured Product (highlighted in catalog)
                </span>
              </label>
            </div>
          </div>

          {/* Row 5: Product Images */}
          <div>
            <label className="input-label">Product Images</label>
            <div className="mt-1">
              <ImageDropzone
                mode="multi"
                value={form.images}
                pendingFiles={newFiles}
                onFilesChange={setNewFiles}
                onRemoveExisting={removeImage}
                maxFiles={6}
              />
            </div>
          </div>

          {/* Modal Actions */}
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary min-w-[130px] flex items-center justify-center gap-2"
            >
              {saving ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  {editing ? 'Saving...' : 'Creating...'}
                </>
              ) : editing ? (
                'Save Changes'
              ) : (
                'Create Product'
              )}
            </button>
          </div>
        </form>

        {/* Existing Product Variants Manager in Edit Mode */}
        {editing && currentItemType !== 'service' && (
          <div className="mt-6 pt-6 border-t border-slate-200">
            <h4 className="text-sm font-bold text-slate-800 mb-3">Product Variants & Price Options</h4>
            <ProductVariantsManager
              productId={editing.id}
              initialVariants={editing.variants || []}
              onUpdate={fetchProducts}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
