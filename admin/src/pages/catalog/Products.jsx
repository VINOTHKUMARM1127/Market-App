import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { uploadImages, deleteImages } from '../../lib/cloudflare';
import { useToast } from '../../components/ui/Toast';
import Pagination from '../../components/ui/Pagination';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { Package, Plus, Pencil, Trash2, X, Loader2, ToggleLeft, ToggleRight } from 'lucide-react';
import ImageDropzone from '../../components/ui/ImageDropzone';
import ProductVariantsManager from './ProductVariantsManager';

export default function Products() {
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sections, setSections] = useState([]);
  const [categories, setCategories] = useState([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [sectionFilter, setSectionFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', category_id: '', section_id: '', unit: '', mrp: '', price: '', images: [] });
  const [newFiles, setNewFiles] = useState([]);
  const pageSize = 20;

  useEffect(() => {
    supabase.from('sections').select('id, name').then(({ data }) => setSections(data || []));
    supabase.from('categories').select('id, name, section_id').then(({ data }) => setCategories(data || []));
  }, []);

  useEffect(() => { fetchProducts(); }, [page, sectionFilter, categoryFilter]);

  async function fetchProducts() {
    setLoading(true);
    let query = supabase.from('products')
      .select('*, section:sections(name), category:categories(name), variants:product_variants(*)', { count: 'exact' })
      .order('created_at', { ascending: false });
    if (sectionFilter) query = query.eq('section_id', sectionFilter);
    if (categoryFilter) query = query.eq('category_id', categoryFilter);
    const from = (page - 1) * pageSize;
    query = query.range(from, from + pageSize - 1);
    const { data, count } = await query;
    setProducts(data || []);
    setTotalCount(count || 0);
    setLoading(false);
  }

  function openEdit(product) {
    setEditing(product);
    setForm({ 
      name: product.name, 
      description: product.description || '', 
      category_id: product.category_id || '', 
      section_id: product.section_id, 
      unit: product.unit || '', 
      mrp: product.mrp || '',
      price: product.price || '',
      images: product.images || [] 
    });
    setNewFiles([]);
    setShowModal(true);
  }

  function openCreate() {
    setEditing(null);
    setForm({ name: '', description: '', category_id: '', section_id: '', unit: '', mrp: '', price: '', images: [] });
    setNewFiles([]);
    setShowModal(true);
  }

  async function saveProduct(e) {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      let images = [...form.images];
      if (newFiles.length > 0) {
        const urls = await uploadImages(newFiles);
        images = [...images, ...urls.filter(Boolean)];
      }

      const payload = {
        name: form.name,
        description: form.description,
        category_id: form.category_id || null,
        section_id: form.section_id,
        images,
      };

      if (editing) {
        // Edit mode doesn't update price/unit on the main product anymore
        const { error } = await supabase.from('products').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast.success('Product updated.');
      } else {
        // For new products, keep the price logic to auto-create the default variant
        const priceNum = form.price ? parseFloat(form.price) : null;
        let mrpNum = form.mrp ? parseFloat(form.mrp) : null;
        if (priceNum !== null && mrpNum === null) mrpNum = parseFloat((priceNum * 1.3).toFixed(2));
        
        payload.unit = form.unit;
        payload.price = priceNum;
        payload.mrp = mrpNum;

        const { data: newProd, error } = await supabase.from('products').insert(payload).select().single();
        if (error) throw error;
        
        // Auto-create default variant
        if (priceNum !== null) {
          const { error: variantErr } = await supabase.from('product_variants').insert({
            product_id: newProd.id,
            label: form.unit || '1 Pack',
            price: priceNum,
            mrp: mrpNum,
            is_default: true,
          });
          if (variantErr) throw variantErr;
        }

        toast.success('Product created.');
      }
      setShowModal(false);
      fetchProducts();
    } catch (err) {
      toast.error(err.message || 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  }

  async function unlistProduct(product) {
    const { error } = await supabase.from('products').update({ is_active: false }).eq('id', product.id);
    if (error) return toast.error(error.message || 'Failed to unlist product.');
    toast.success('Product unlisted.');
    fetchProducts();
  }

  async function deleteProduct(product) {
    if (!confirm('Delete this product?')) return;
    const { error } = await supabase.from('products').delete().eq('id', product.id);
    if (error) {
      if (error.message?.includes('violates foreign key') || error.code === '23503') {
        if (confirm("This product has past orders and cannot be deleted. Unlist it instead so customers no longer see it.")) {
          unlistProduct(product);
        }
      } else {
        toast.error(error.message || 'Failed to delete product.');
      }
      return;
    }
    if (product.images?.length) deleteImages(product.images);
    toast.success('Product deleted.');
    fetchProducts();
  }

  async function toggleActive(product) {
    const newActive = !product.is_active;
    const { error } = await supabase.from('products').update({ is_active: newActive }).eq('id', product.id);
    if (error) return toast.error(error.message || 'Failed to toggle status.');
    toast.success(newActive ? 'Product activated.' : 'Product deactivated.');
    fetchProducts();
  }

  function removeImage(idx) {
    setForm({ ...form, images: form.images.filter((_, i) => i !== idx) });
  }

  const filteredCats = sectionFilter ? categories.filter((c) => c.section_id === sectionFilter) : categories;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">Master Products</h1>
        <button onClick={openCreate} className="btn-primary"><Plus size={16} /> Add Product</button>
      </div>

      <div className="glass-card p-4 flex flex-wrap gap-3">
        <select value={sectionFilter} onChange={(e) => { setSectionFilter(e.target.value); setCategoryFilter(''); setPage(1); }} className="select min-w-[140px]">
          <option value="">All Sections</option>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }} className="select min-w-[160px]">
          <option value="">All Categories</option>
          {filteredCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={8} rows={5} /> : products.length === 0 ? (
          <EmptyState icon={Package} title="No products" description="Add your first product." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr><th>Image</th><th>Name</th><th>Section</th><th>Category</th><th>Unit/Sizes</th><th>Price Range</th><th>Active</th><th></th></tr></thead>
                <tbody>
                  {products.map((p) => {
                    const activeVariants = (p.variants || []).filter(v => v.is_active);
                    const defaultVariant = activeVariants.find(v => v.is_default) || activeVariants[0];
                    let priceDisplay = <span className="text-slate-400 text-xs">Legacy: ₹{p.price || '-'}</span>;
                    if (activeVariants.length > 1) {
                      const min = Math.min(...activeVariants.map(v => v.price));
                      const max = Math.max(...activeVariants.map(v => v.price));
                      priceDisplay = <span className="text-xs font-medium bg-slate-100 px-2 py-1 rounded">{activeVariants.length} sizes · ₹{min}–₹{max}</span>;
                    } else if (activeVariants.length === 1) {
                      priceDisplay = <span className="font-medium">₹{activeVariants[0].price} {activeVariants[0].mrp && <span className="text-xs line-through text-slate-400 ml-1">₹{activeVariants[0].mrp}</span>}</span>;
                    }
                    
                    return (
                      <tr key={p.id}>
                        <td>
                          {p.images?.[0] ? (
                            <img src={p.images[0]} alt="" className="w-10 h-10 rounded-lg object-cover" />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-surface-800 flex items-center justify-center"><Package size={16} className="text-gray-600" /></div>
                          )}
                        </td>
                        <td className="text-sm font-medium text-slate-700">{p.name}</td>
                        <td className="text-sm text-slate-500">{p.section?.name}</td>
                        <td className="text-slate-500">{p.category?.name || '-'}</td>
                        <td className="text-slate-500">{activeVariants.length > 0 ? (defaultVariant ? defaultVariant.label : '-') : (p.unit || '-')}</td>
                        <td className="text-slate-500 font-medium">{priceDisplay}</td>
                        <td>
                          <button onClick={() => toggleActive(p)} className="btn-ghost btn-sm p-1" title={p.is_active ? 'Deactivate' : 'Activate'}>
                            {p.is_active ? <ToggleRight size={18} className="text-success-400" /> : <ToggleLeft size={18} className="text-slate-500" />}
                          </button>
                        </td>
                        <td>
                          <div className="flex gap-1 justify-end">
                            {p.is_active && (
                              <button onClick={() => unlistProduct(p)} className="btn-ghost btn-sm text-slate-500" title="Unlist">Unlist</button>
                            )}
                            <button onClick={() => openEdit(p)} className="btn-ghost btn-sm" title="Edit"><Pencil size={12} /></button>
                            <button onClick={() => deleteProduct(p)} className="btn-ghost btn-sm text-danger-400" title="Delete"><Trash2 size={12} /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3"><Pagination currentPage={page} totalPages={Math.ceil(totalCount / pageSize)} onPageChange={setPage} /></div>
          </>
        )}
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Product' : 'Add Product'} size="lg">
        <form onSubmit={saveProduct} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div><label className="input-label">Name *</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            {!editing && <div><label className="input-label">Unit / Label</label><input className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="e.g. 500g, 1 Pack" /></div>}
          </div>
          <div><label className="input-label">Description</label><textarea className="input min-h-[80px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Section *</label>
              <select required className="input" value={form.section_id} onChange={e => setForm({ ...form, section_id: e.target.value, category_id: '' })}>
                <option value="" disabled>Select</option>
                {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Category *</label>
              {form.section_id && categories.filter(c => c.section_id === form.section_id).length === 0 ? (
                <p className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
                  This section has no categories yet — create one on the Categories page first.
                </p>
              ) : (
                <select required className="input" value={form.category_id} onChange={e => setForm({ ...form, category_id: e.target.value })}>
                  <option value="" disabled>Select</option>
                  {categories.filter(c => c.section_id === form.section_id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </div>
          </div>

          {!editing && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">MRP (Optional)</label>
                <input type="number" step="0.01" className="input" value={form.mrp} onChange={e => setForm({ ...form, mrp: e.target.value })} placeholder="e.g. 130" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Price *</label>
                <input required type="number" step="0.01" className="input" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} placeholder="e.g. 100" />
              </div>
            </div>
          )}

          <div>
            <label className="input-label">Images</label>
            <div className="mt-2">
              <ImageDropzone
                mode="multi"
                value={form.images}
                pendingFiles={newFiles}
                onFilesChange={setNewFiles}
                onRemoveExisting={(idx) => removeImage(idx)}
                maxFiles={6}
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving || (form.section_id && categories.filter(c => c.section_id === form.section_id).length === 0)} className="btn-primary">{saving ? <><Loader2 size={14} className="animate-spin" /> {editing ? 'Updating...' : 'Creating...'}</> : editing ? 'Update Product Details' : 'Create Product'}</button>
          </div>
        </form>

        {editing && (
          <ProductVariantsManager 
            productId={editing.id} 
            initialVariants={editing.variants || []} 
            onUpdate={fetchProducts}
          />
        )}
      </Modal>
    </div>
  );
}
