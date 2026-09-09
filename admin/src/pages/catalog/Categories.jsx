import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { uploadImage, deleteImages } from '../../lib/cloudflare';
import { useToast } from '../../components/ui/Toast';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import {
  Layers, Plus, GripVertical, ChevronRight, ToggleLeft, ToggleRight,
  Pencil, Trash2, Loader2, AlertTriangle,
} from 'lucide-react';
import ImageDropzone from '../../components/ui/ImageDropzone';

export default function Categories() {
  const toast = useToast();
  const [sections, setSections] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState(null);

  // Create / Edit modal
  const [showModal, setShowModal] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [saving, setSaving] = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [form, setForm] = useState({ name: '', parent_id: '', sort_order: 0 });

  // Delete modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingCat, setDeletingCat] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [directProductCount, setDirectProductCount] = useState(0);
  const [subCategories, setSubCategories] = useState([]);
  const [orphanedProductCount, setOrphanedProductCount] = useState(0);
  const [deleteForm, setDeleteForm] = useState({
    directProductAction: 'unassign',
    directProductTargetId: '',
    subcategoryAction: 'move',
    subcategoryTargetParentId: '',
    orphanedProductAction: 'unassign',
    orphanedProductTargetId: '',
  });

  // ── Bootstrap ──────────────────────────────────────────────
  useEffect(() => {
    supabase.from('sections').select('id, name, theme_color').then(({ data }) => {
      setSections(data || []);
      if (data?.length > 0) setActiveSection(data[0].id);
    });
  }, []);

  useEffect(() => { if (activeSection) fetchCategories(); }, [activeSection]);

  async function fetchCategories() {
    setLoading(true);
    const { data } = await supabase.from('categories').select('*').eq('section_id', activeSection).order('sort_order');
    setCategories(data || []);
    setLoading(false);
  }

  // ── Tree helpers ───────────────────────────────────────────
  function buildTree(cats, parentId = null) {
    return cats.filter((c) => c.parent_id === parentId).sort((a, b) => a.sort_order - b.sort_order);
  }

  // ── Toggle active ──────────────────────────────────────────
  async function toggleActive(cat) {
    const { error } = await supabase.from('categories').update({ is_active: !cat.is_active }).eq('id', cat.id);
    if (error) {
      toast.error(error.message || 'Failed to toggle category status.');
      return;
    }
    fetchCategories();
  }

  // ── Save (create / edit) ───────────────────────────────────
  async function saveCategory(e) {
    e.preventDefault();
    setSaving(true);
    try {
      let image_url = editingCat?.image_url || null;
      if (imageFile) {
        image_url = await uploadImage(imageFile);
      }
      const payload = { name: form.name, section_id: activeSection, parent_id: form.parent_id || null, sort_order: parseInt(form.sort_order) || 0, image_url };
      if (editingCat) {
        const { error } = await supabase.from('categories').update(payload).eq('id', editingCat.id);
        if (error) throw error;
        toast.success('Category updated.');
      } else {
        const { error } = await supabase.from('categories').insert(payload);
        if (error) throw error;
        toast.success('Category created.');
      }
      setShowModal(false);
      setEditingCat(null);
      setImageFile(null);
      setForm({ name: '', parent_id: '', sort_order: 0 });
      fetchCategories();
    } catch (err) {
      toast.error(err.message || 'Failed to save category.');
    } finally {
      setSaving(false);
    }
  }

  function openEdit(cat) {
    setEditingCat(cat);
    setForm({ name: cat.name, parent_id: cat.parent_id || '', sort_order: cat.sort_order });
    setImageFile(null);
    setShowModal(true);
  }

  // ── Delete ─────────────────────────────────────────────────
  async function openDelete(cat) {
    setDeletingCat(cat);
    setDeleteForm({
      directProductAction: 'unassign',
      directProductTargetId: '',
      subcategoryAction: 'move',
      subcategoryTargetParentId: '',
      orphanedProductAction: 'unassign',
      orphanedProductTargetId: '',
    });

    // Fetch counts for the confirmation dialog
    const [{ count: prodCount }, subs] = await Promise.all([
      supabase.from('products').select('id', { count: 'exact', head: true }).eq('category_id', cat.id),
      Promise.resolve(categories.filter((c) => c.parent_id === cat.id)),
    ]);

    setDirectProductCount(prodCount || 0);
    setSubCategories(subs);

    // If there are subcategories, count products inside them
    if (subs.length > 0) {
      const subIds = subs.map((s) => s.id);
      const { count: orphanCount } = await supabase
        .from('products')
        .select('id', { count: 'exact', head: true })
        .in('category_id', subIds);
      setOrphanedProductCount(orphanCount || 0);
    } else {
      setOrphanedProductCount(0);
    }

    setShowDeleteModal(true);
  }

  async function executeDelete() {
    if (!deletingCat) return;
    setDeleting(true);
    try {
      const args = { p_category_id: deletingCat.id };

      // Direct products
      if (directProductCount > 0) {
        args.p_direct_product_action = deleteForm.directProductAction;
        if (deleteForm.directProductAction === 'move') {
          if (!deleteForm.directProductTargetId) {
            toast.error('Please select a target category to move products into.');
            setDeleting(false);
            return;
          }
          args.p_direct_product_target_id = deleteForm.directProductTargetId;
        }
      }

      // Subcategories
      if (subCategories.length > 0) {
        args.p_subcategory_action = deleteForm.subcategoryAction;
        if (deleteForm.subcategoryAction === 'move') {
          if (!deleteForm.subcategoryTargetParentId) {
            toast.error('Please select a target parent category to move subcategories into.');
            setDeleting(false);
            return;
          }
          args.p_subcategory_target_parent_id = deleteForm.subcategoryTargetParentId;
        }

        // Orphaned products inside subcategories being deleted
        if (deleteForm.subcategoryAction === 'delete' && orphanedProductCount > 0) {
          args.p_orphaned_product_action = deleteForm.orphanedProductAction;
          if (deleteForm.orphanedProductAction === 'move') {
            if (!deleteForm.orphanedProductTargetId) {
              toast.error('Please select a target category to move subcategory products into.');
              setDeleting(false);
              return;
            }
            args.p_orphaned_product_target_id = deleteForm.orphanedProductTargetId;
          }
        }
      }

      const { data, error } = await supabase.rpc('admin_delete_category', args);
      if (error) throw error;

      // Best-effort R2 cleanup with returned image URLs
      if (data && data.length > 0) {
        deleteImages(data);
      }

      toast.success(`"${deletingCat.name}" deleted.`);
      setShowDeleteModal(false);
      setDeletingCat(null);
      fetchCategories();
    } catch (err) {
      toast.error(err.message || 'Failed to delete category.');
    } finally {
      setDeleting(false);
    }
  }

  // ── Eligible target categories (same section, not the one being deleted) ──
  function getEligibleTargets(excludeId) {
    return categories.filter((c) => c.id !== excludeId && c.section_id === activeSection);
  }
  function getEligibleTopLevel(excludeId) {
    return categories.filter((c) => c.id !== excludeId && c.parent_id === null && c.section_id === activeSection);
  }

  // ── Render tree ────────────────────────────────────────────
  function renderTree(parentId = null, depth = 0) {
    const children = buildTree(categories, parentId);
    if (children.length === 0) return null;
    return (
      <div className={depth > 0 ? 'ml-6 border-l border-slate-200 pl-4' : ''}>
        {children.map((cat) => (
          <div key={cat.id}>
            <div className="flex items-center gap-3 py-2.5 px-3 rounded-xl hover:bg-slate-50 transition-colors group">
              <GripVertical size={14} className="text-gray-600 cursor-grab" />
              <ChevronRight size={14} className={`text-slate-500 transition-transform ${buildTree(categories, cat.id).length > 0 ? 'rotate-90' : 'opacity-0'}`} />
              {cat.image_url && <img src={cat.image_url} alt="" className="w-6 h-6 rounded bg-slate-100 object-cover shrink-0" />}
              <span className={`text-sm flex-1 ${cat.is_active ? 'text-slate-700' : 'text-slate-500 line-through'}`}>{cat.name}</span>
              <span className="text-xs text-gray-600">#{cat.sort_order}</span>
              <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity">
                <button onClick={() => openEdit(cat)} className="btn-ghost btn-sm p-1"><Pencil size={12} /></button>
                <button onClick={() => toggleActive(cat)} className="btn-ghost btn-sm p-1">
                  {cat.is_active ? <ToggleRight size={16} className="text-success-400" /> : <ToggleLeft size={16} className="text-slate-500" />}
                </button>
                <button onClick={() => openDelete(cat)} className="btn-ghost btn-sm p-1 text-danger-400"><Trash2 size={12} /></button>
              </div>
            </div>
            {renderTree(cat.id, depth + 1)}
          </div>
        ))}
      </div>
    );
  }

  const topLevelCats = categories.filter((c) => !c.parent_id);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">Categories</h1>
        <button onClick={() => { setEditingCat(null); setForm({ name: '', parent_id: '', sort_order: categories.length }); setImageFile(null); setShowModal(true); }} className="btn-primary"><Plus size={16} /> Add Category</button>
      </div>

      {/* Section tabs */}
      <div className="flex items-center gap-2">
        {sections.map((s) => (
          <button key={s.id} onClick={() => setActiveSection(s.id)} className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${activeSection === s.id ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>{s.name}</button>
        ))}
      </div>

      <div className="glass-card p-6">
        {loading ? <SkeletonTable columns={5} rows={5} /> : categories.length === 0 ? (
          <EmptyState icon={Layers} title="No categories" description="Add your first category for this section." />
        ) : renderTree()}
      </div>

      {/* ── Create / Edit Modal ──────────────────────────── */}
      <Modal isOpen={showModal} onClose={() => { setShowModal(false); setEditingCat(null); setImageFile(null); }} title={editingCat ? 'Edit Category' : 'Add Category'}>
        <form onSubmit={saveCategory} className="space-y-4">
          <div><label className="input-label">Name *</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="input-label">Parent Category</label>
            <select className="select" value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })}>
              <option value="">None (top level)</option>
              {topLevelCats.filter((c) => c.id !== editingCat?.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div><label className="input-label">Sort Order</label><input className="input" type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} /></div>
          <div>
            <label className="input-label">Image (Optional, required for Services)</label>
            <div className="mt-2">
              <ImageDropzone
                mode="single"
                value={editingCat?.image_url || ''}
                pendingFiles={imageFile ? [imageFile] : []}
                onFilesChange={(files) => setImageFile(files[0] || null)}
                onRemoveExisting={() => {
                  if (editingCat) setEditingCat({ ...editingCat, image_url: null });
                }}
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? <><Loader2 size={14} className="animate-spin" /> Uploading...</> : editingCat ? 'Update' : 'Create'}</button>
          </div>
        </form>
      </Modal>

      {/* ── Delete Confirmation Modal ────────────────────── */}
      <Modal isOpen={showDeleteModal} onClose={() => { setShowDeleteModal(false); setDeletingCat(null); }} title="Delete Category" size="lg">
        {deletingCat && (
          <div className="space-y-5">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200">
              <AlertTriangle size={20} className="text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-red-800">
                  You're about to delete <strong>"{deletingCat.name}"</strong>.
                </p>
                <p className="text-sm text-red-600 mt-1">This action cannot be undone. Products will never be deleted — they'll be moved or unassigned.</p>
              </div>
            </div>

            {/* ── Direct products ── */}
            {directProductCount > 0 && (
              <div className="space-y-2 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-sm font-medium text-slate-700">
                  📦 {directProductCount} product{directProductCount > 1 ? 's' : ''} in this category
                </p>
                <div className="flex flex-col gap-2 ml-4">
                  <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                    <input type="radio" name="directAction" checked={deleteForm.directProductAction === 'unassign'} onChange={() => setDeleteForm({ ...deleteForm, directProductAction: 'unassign' })} />
                    Unassign (remove category, keep products)
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                    <input type="radio" name="directAction" checked={deleteForm.directProductAction === 'move'} onChange={() => setDeleteForm({ ...deleteForm, directProductAction: 'move' })} />
                    Move to another category
                  </label>
                  {deleteForm.directProductAction === 'move' && (
                    <select className="select ml-6 max-w-xs" value={deleteForm.directProductTargetId} onChange={(e) => setDeleteForm({ ...deleteForm, directProductTargetId: e.target.value })}>
                      <option value="">Select target category…</option>
                      {getEligibleTargets(deletingCat.id).map((c) => <option key={c.id} value={c.id}>{c.parent_id ? '  └ ' : ''}{c.name}</option>)}
                    </select>
                  )}
                </div>
              </div>
            )}

            {/* ── Subcategories ── */}
            {subCategories.length > 0 && (
              <div className="space-y-2 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-sm font-medium text-slate-700">
                  📁 {subCategories.length} subcategor{subCategories.length > 1 ? 'ies' : 'y'}: {subCategories.map((s) => s.name).join(', ')}
                </p>
                <div className="flex flex-col gap-2 ml-4">
                  <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                    <input type="radio" name="subAction" checked={deleteForm.subcategoryAction === 'move'} onChange={() => setDeleteForm({ ...deleteForm, subcategoryAction: 'move' })} />
                    Move to another parent category
                  </label>
                  {deleteForm.subcategoryAction === 'move' && (
                    <select className="select ml-6 max-w-xs" value={deleteForm.subcategoryTargetParentId} onChange={(e) => setDeleteForm({ ...deleteForm, subcategoryTargetParentId: e.target.value })}>
                      <option value="">Select target parent…</option>
                      {getEligibleTopLevel(deletingCat.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  )}
                  <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                    <input type="radio" name="subAction" checked={deleteForm.subcategoryAction === 'delete'} onChange={() => setDeleteForm({ ...deleteForm, subcategoryAction: 'delete' })} />
                    Delete subcategories too
                  </label>
                </div>

                {/* ── Orphaned products inside deleted subcategories ── */}
                {deleteForm.subcategoryAction === 'delete' && orphanedProductCount > 0 && (
                  <div className="space-y-2 ml-4 p-3 rounded-lg bg-amber-50 border border-amber-200">
                    <p className="text-sm font-medium text-amber-800">
                      ⚠️ {orphanedProductCount} product{orphanedProductCount > 1 ? 's' : ''} inside those subcategories
                    </p>
                    <div className="flex flex-col gap-2 ml-4">
                      <label className="flex items-center gap-2 text-sm text-amber-700 cursor-pointer">
                        <input type="radio" name="orphanAction" checked={deleteForm.orphanedProductAction === 'unassign'} onChange={() => setDeleteForm({ ...deleteForm, orphanedProductAction: 'unassign' })} />
                        Unassign (remove category, keep products)
                      </label>
                      <label className="flex items-center gap-2 text-sm text-amber-700 cursor-pointer">
                        <input type="radio" name="orphanAction" checked={deleteForm.orphanedProductAction === 'move'} onChange={() => setDeleteForm({ ...deleteForm, orphanedProductAction: 'move' })} />
                        Move to another category
                      </label>
                      {deleteForm.orphanedProductAction === 'move' && (
                        <select className="select ml-6 max-w-xs" value={deleteForm.orphanedProductTargetId} onChange={(e) => setDeleteForm({ ...deleteForm, orphanedProductTargetId: e.target.value })}>
                          <option value="">Select target category…</option>
                          {getEligibleTargets(deletingCat.id).map((c) => <option key={c.id} value={c.id}>{c.parent_id ? '  └ ' : ''}{c.name}</option>)}
                        </select>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── No products, no subcategories → simple confirm ── */}
            {directProductCount === 0 && subCategories.length === 0 && (
              <p className="text-sm text-slate-600">This category has no products or subcategories — it can be safely deleted.</p>
            )}

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => { setShowDeleteModal(false); setDeletingCat(null); }} className="btn-secondary">Cancel</button>
              <button type="button" onClick={executeDelete} disabled={deleting} className="btn-primary" style={{ backgroundColor: 'var(--color-danger-500, #ef4444)' }}>
                {deleting ? <><Loader2 size={14} className="animate-spin" /> Deleting...</> : 'Delete Category'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
