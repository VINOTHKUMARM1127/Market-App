import React, { useState, useEffect } from 'react';
import { Wrench, Plus, Edit2, Trash2, ArrowUp, ArrowDown, Image as ImageIcon, CheckCircle, XCircle, RefreshCw, FolderPlus } from 'lucide-react';
import supabase from '../../lib/supabase';
import { useToast } from '../../components/ui/Toast';
import Modal from '../../components/ui/Modal';
import ImageDropzone from '../../components/ui/ImageDropzone';
import { uploadImage, deleteImage } from '../../lib/cloudflare';

export default function ServiceCategories() {
  const toast = useToast();
  const [serviceSection, setServiceSection] = useState(null);
  const [categories, setCategories] = useState([]);
  const [requestCounts, setRequestCounts] = useState({});
  const [loading, setLoading] = useState(true);

  // Edit / Create Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState(null); // null = new
  const [form, setForm] = useState({
    name: '',
    parent_id: '',
    description: '',
    sort_order: 10,
    image_url: '',
    is_active: true,
  });
  const [imageFile, setImageFile] = useState(null);
  const [saving, setSaving] = useState(false);

  async function loadData() {
    setLoading(true);
    try {
      // Find Services section
      const { data: secData } = await supabase
        .from('sections')
        .select('*')
        .eq('name', 'Services')
        .single();

      if (!secData) {
        toast.error('Services section not found');
        setLoading(false);
        return;
      }
      setServiceSection(secData);

      // Fetch all service categories for this section
      const { data: catData, error: catErr } = await supabase
        .from('categories')
        .select('*')
        .eq('section_id', secData.id)
        .order('sort_order', { ascending: true });

      if (catErr) throw catErr;
      setCategories(catData || []);

      // Fetch service request counts grouped by category_id
      const { data: reqCounts } = await supabase
        .from('service_requests')
        .select('category_id');

      const countMap = {};
      (reqCounts || []).forEach((r) => {
        if (r.category_id) {
          countMap[r.category_id] = (countMap[r.category_id] || 0) + 1;
        }
      });
      setRequestCounts(countMap);
    } catch (err) {
      console.error('Failed to load service categories:', err);
      toast.error('Failed to load service categories');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const l2Categories = categories.filter((c) => !c.parent_id);

  function openCreateModal(parentId = '') {
    setEditingCat(null);
    setForm({
      name: '',
      parent_id: parentId,
      description: '',
      sort_order: categories.length + 1,
      image_url: '',
      is_active: true,
    });
    setImageFile(null);
    setModalOpen(true);
  }

  function openEditModal(cat) {
    setEditingCat(cat);
    setForm({
      name: cat.name,
      parent_id: cat.parent_id || '',
      description: cat.description || '',
      sort_order: cat.sort_order || 10,
      image_url: cat.image_url || '',
      is_active: cat.is_active ?? true,
    });
    setImageFile(null);
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.name.trim()) return toast.error('Category name is required');
    if (!serviceSection?.id) return toast.error('Services section missing');

    setSaving(true);
    try {
      let imageUrl = form.image_url;
      if (imageFile) {
        const uploaded = await uploadImage(imageFile);
        if (uploaded) {
          if (form.image_url && form.image_url !== uploaded) {
            deleteImage(form.image_url).catch(() => {});
          }
          imageUrl = uploaded;
        }
      }

      const payload = {
        name: form.name.trim(),
        section_id: serviceSection.id,
        parent_id: form.parent_id || null,
        description: form.description?.trim() || null,
        image_url: imageUrl,
        item_type: 'service',
        is_active: form.is_active,
        status: form.is_active ? 'active' : 'inactive',
        sort_order: parseInt(form.sort_order, 10) || 10,
      };

      if (editingCat) {
        const { error } = await supabase.from('categories').update(payload).eq('id', editingCat.id);
        if (error) throw error;
        toast.success(`Service category "${payload.name}" updated`);
      } else {
        const { error } = await supabase.from('categories').insert(payload);
        if (error) throw error;
        toast.success(`Service category "${payload.name}" created`);
      }

      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to save service category');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(cat) {
    const newActive = !cat.is_active;
    try {
      const { error } = await supabase
        .from('categories')
        .update({ is_active: newActive, status: newActive ? 'active' : 'inactive' })
        .eq('id', cat.id);
      if (error) throw error;
      toast.success(`${cat.name} ${newActive ? 'activated' : 'deactivated'}`);
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? { ...c, is_active: newActive } : c)));
    } catch (err) {
      toast.error('Failed to update status');
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Wrench className="text-sky-600" size={24} />
            Service Categories Management
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Configure the 5 L2 service verticals (Repair, Cleaning, Beauty, etc.) and their L3 bookable service specialists.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => openCreateModal('')} className="btn-primary btn-sm flex items-center gap-1.5">
            <FolderPlus size={14} /> New Vertical (L2)
          </button>
          <button onClick={loadData} className="btn-secondary btn-sm flex items-center gap-1.5">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-sm text-slate-500">
          <RefreshCw size={18} className="animate-spin text-sky-600 mr-2" />
          Loading service hierarchy...
        </div>
      ) : l2Categories.length === 0 ? (
        <div className="glass-card p-12 text-center text-slate-400">
          No service verticals configured yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-start">
          {l2Categories.map((l2) => {
            const children = categories.filter((c) => c.parent_id === l2.id);
            const verticalRequests = children.reduce((sum, ch) => sum + (requestCounts[ch.id] || 0), 0);

            return (
              <div key={l2.id} className="glass-card p-5 border border-slate-200/80 space-y-4">
                {/* L2 Vertical Header */}
                <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                      <h2 className="text-base font-bold text-slate-800">{l2.name}</h2>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {children.length} specialized services · {verticalRequests} total bookings
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditModal(l2)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      title="Edit Vertical"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      onClick={() => openCreateModal(l2.id)}
                      className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50"
                      title="Add Service under this Vertical"
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                </div>

                {/* L3 Children List */}
                <div className="space-y-2">
                  {children.length === 0 ? (
                    <p className="text-xs text-slate-400 py-3 text-center">No service specialists added yet</p>
                  ) : (
                    children.map((sub) => {
                      const count = requestCounts[sub.id] || 0;
                      return (
                        <div
                          key={sub.id}
                          className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 flex items-center justify-between transition-colors"
                        >
                          <div className="flex items-center gap-2.5">
                            {sub.image_url ? (
                              <img src={sub.image_url} alt="" className="w-8 h-8 rounded-lg object-cover border border-slate-200" />
                            ) : (
                              <div className="w-8 h-8 rounded-lg bg-sky-100 flex items-center justify-center text-sky-600">
                                <Wrench size={14} />
                              </div>
                            )}
                            <div>
                              <p className="text-xs font-bold text-slate-800">{sub.name}</p>
                              <span className="text-[10px] text-slate-400">{count} customer requests</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleToggleActive(sub)}
                              className={`p-1 rounded text-xs ${sub.is_active ? 'text-emerald-600' : 'text-slate-400'}`}
                              title={sub.is_active ? 'Active' : 'Inactive'}
                            >
                              {sub.is_active ? <CheckCircle size={14} /> : <XCircle size={14} />}
                            </button>
                            <button
                              onClick={() => openEditModal(sub)}
                              className="p-1 rounded text-slate-400 hover:text-slate-700"
                              title="Edit"
                            >
                              <Edit2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Service Category */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingCat ? `Edit Service: ${editingCat.name}` : form.parent_id ? 'Add New Service Specialist (L3)' : 'New Service Vertical (L2)'}
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="input-label">Service Name *</label>
            <input
              type="text"
              required
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. AC Repair, Electrician, Pest Control"
            />
          </div>

          <div>
            <label className="input-label">Parent Vertical (L2)</label>
            <select
              className="select"
              value={form.parent_id}
              onChange={(e) => setForm({ ...form, parent_id: e.target.value })}
            >
              <option value="">None (Top-Level Vertical like Repair, Cleaning)</option>
              {l2Categories
                .filter((c) => !editingCat || c.id !== editingCat.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
          </div>

          <div>
            <label className="input-label">Service Description</label>
            <textarea
              className="input min-h-[70px]"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Scope of work, standard inspection process..."
            />
          </div>

          <div>
            <label className="input-label">Service Image / Icon</label>
            <ImageDropzone
              mode="single"
              value={form.image_url}
              pendingFiles={imageFile ? [imageFile] : []}
              onFilesChange={(files) => setImageFile(files[0] || null)}
              onRemoveExisting={() => setForm({ ...form, image_url: '' })}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="input-label">Sort Order</label>
              <input
                type="number"
                className="input"
                value={form.sort_order}
                onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
              />
            </div>
            <div className="flex items-center gap-2 pt-6">
              <input
                type="checkbox"
                id="svc_is_active"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="w-4 h-4 rounded text-sky-600 border-slate-300"
              />
              <label htmlFor="svc_is_active" className="text-xs font-semibold text-slate-700">
                Active in Customer App
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary min-w-[120px]">
              {saving ? 'Saving...' : 'Save Service'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
