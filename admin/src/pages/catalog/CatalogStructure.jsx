import { useState, useEffect, useMemo, useCallback } from 'react';
import supabase from '../../lib/supabase';
import { uploadImage, deleteImage, deleteImages } from '../../lib/cloudflare';
import { useToast } from '../../components/ui/Toast';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import {
  Layers, Plus, ToggleLeft, ToggleRight,
  Pencil, Trash2, Loader2, AlertTriangle, Image as ImageIcon,
  X, ArrowUp, ArrowDown, Tag, FolderTree, RefreshCw
} from 'lucide-react';
import ImageDropzone from '../../components/ui/ImageDropzone';

// Curated list of icons supported across the web admin & customer mobile app
const SUPPORTED_ICONS = [
  { id: 'shopping-basket', label: 'Shopping Basket (Groceries)' },
  { id: 'beef', label: 'Beef / Meat' },
  { id: 'shirt', label: 'Shirt (Fashion)' },
  { id: 'wrench', label: 'Wrench (Services)' },
  { id: 'utensils', label: 'Utensils (Food & Dining)' },
  { id: 'baby', label: 'Baby (Baby & Kids)' },
  { id: 'tv', label: 'TV (Electronics)' },
  { id: 'home', label: 'Home (Home & Living)' },
  { id: 'car', label: 'Car (Automotive)' },
  { id: 'fish', label: 'Fish (Seafood)' },
  { id: 'cake', label: 'Cake (Bakery)' },
  { id: 'package', label: 'Package (General)' },
];

export default function CatalogStructure() {
  const toast = useToast();

  // Primary Data
  const [groups, setGroups] = useState([]);
  const [sections, setSections] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  // Selection
  const [selectedSectionId, setSelectedSectionId] = useState(null);
  const [selectedCatId, setSelectedCatId] = useState(null);

  // Left Panel: Section Edit/Create Modal
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState(null);
  const [sectionSaving, setSectionSaving] = useState(false);
  const [sectionForm, setSectionForm] = useState({
    name: '',
    group_id: '',
    theme_color: '#6366f1',
    icon: 'package',
    sort_order: 0,
    is_active: true,
  });

  // Right Panel: Category Edit Form
  const [catSaving, setCatSaving] = useState(false);
  const [catImageFile, setCatImageFile] = useState(null);
  const [catForm, setCatForm] = useState({
    name: '',
    parent_id: '',
    item_type: 'physical',
    image_url: null,
    is_active: true,
    sort_order: 0,
  });

  // Category Delete Dialog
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

  // ── Bootstrap Data ──────────────────────────────────────────
  const fetchAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [grpRes, secRes, catRes] = await Promise.all([
        supabase.from('section_groups').select('*').order('sort_order'),
        supabase.from('sections').select('*').order('sort_order'),
        supabase.from('categories').select('*').order('sort_order'),
      ]);

      if (grpRes.error) throw grpRes.error;
      if (secRes.error) throw secRes.error;
      if (catRes.error) throw catRes.error;

      setGroups(grpRes.data || []);
      const secs = secRes.data || [];
      setSections(secs);
      setCategories(catRes.data || []);

      // Retain or select default section
      if (secs.length > 0) {
        setSelectedSectionId((prev) => (prev && secs.some((s) => s.id === prev) ? prev : secs[0].id));
      }
    } catch (err) {
      console.error('Failed to load catalog tree:', err);
      toast.error('Failed to load catalog structure');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  // Selected Section Object
  const selectedSection = useMemo(() => {
    return sections.find((s) => s.id === selectedSectionId) || null;
  }, [sections, selectedSectionId]);

  // Categories belonging to selected section
  const sectionCategories = useMemo(() => {
    if (!selectedSectionId) return [];
    return categories.filter((c) => c.section_id === selectedSectionId);
  }, [categories, selectedSectionId]);

  // Selected Category Object
  const selectedCategory = useMemo(() => {
    if (!selectedCatId) return null;
    return categories.find((c) => c.id === selectedCatId) || null;
  }, [categories, selectedCatId]);

  // Sync right panel form when selected category changes
  useEffect(() => {
    if (selectedCategory) {
      setCatForm({
        name: selectedCategory.name,
        parent_id: selectedCategory.parent_id || '',
        item_type: selectedCategory.item_type || 'physical',
        image_url: selectedCategory.image_url || null,
        is_active: selectedCategory.is_active ?? true,
        sort_order: selectedCategory.sort_order || 0,
      });
      setCatImageFile(null);
    } else {
      setCatForm({
        name: '',
        parent_id: '',
        item_type: 'physical',
        image_url: null,
        is_active: true,
        sort_order: 0,
      });
      setCatImageFile(null);
    }
  }, [selectedCategory]);

  // ── Descendants Helper (Prevents cyclic parent assignments & delete targets) ──
  const getDescendantIds = useCallback((catId, allCats) => {
    const descendants = new Set();
    function collect(id) {
      allCats.forEach((c) => {
        if (c.parent_id === id && !descendants.has(c.id)) {
          descendants.add(c.id);
          collect(c.id);
        }
      });
    }
    collect(catId);
    return descendants;
  }, []);

  // ── SECTION ACTIONS (Left Panel) ────────────────────────────
  function openCreateSection(groupId) {
    setEditingSection(null);
    setSectionForm({
      name: '',
      group_id: groupId || (groups[0]?.id || ''),
      theme_color: '#6366f1',
      icon: 'package',
      sort_order: sections.length + 1,
      is_active: true,
    });
    setSectionModalOpen(true);
  }

  function openEditSection(sec) {
    setEditingSection(sec);
    setSectionForm({
      name: sec.name,
      group_id: sec.group_id || '',
      theme_color: sec.theme_color || '#6366f1',
      icon: sec.icon || 'package',
      sort_order: sec.sort_order || 0,
      is_active: sec.is_active ?? true,
    });
    setSectionModalOpen(true);
  }

  async function saveSection(e) {
    e.preventDefault();
    if (!sectionForm.name.trim()) return toast.error('Section name is required');
    if (!sectionForm.group_id) return toast.error('Parent group is required');

    setSectionSaving(true);
    try {
      const payload = {
        name: sectionForm.name.trim(),
        group_id: sectionForm.group_id,
        theme_color: sectionForm.theme_color,
        icon: sectionForm.icon,
        sort_order: parseInt(sectionForm.sort_order, 10) || 0,
        is_active: sectionForm.is_active,
      };

      if (editingSection) {
        const { error } = await supabase.from('sections').update(payload).eq('id', editingSection.id);
        if (error) throw error;
        toast.success(`Section "${payload.name}" updated`);
      } else {
        const { data, error } = await supabase.from('sections').insert(payload).select().single();
        if (error) throw error;
        toast.success(`Section "${payload.name}" created`);
        setSelectedSectionId(data.id);
      }

      setSectionModalOpen(false);
      fetchAllData();
    } catch (err) {
      console.error('Save section error:', err);
      toast.error(err.message || 'Failed to save section');
    } finally {
      setSectionSaving(false);
    }
  }

  async function toggleSectionActive(sec, e) {
    e.stopPropagation();
    const newActive = !sec.is_active;
    try {
      const { error } = await supabase.from('sections').update({ is_active: newActive }).eq('id', sec.id);
      if (error) throw error;
      toast.success(`${sec.name} ${newActive ? 'activated' : 'deactivated'}`);
      setSections((prev) => prev.map((s) => (s.id === sec.id ? { ...s, is_active: newActive } : s)));
    } catch (err) {
      toast.error(err.message || 'Failed to update section status');
    }
  }

  async function moveSectionOrder(sec, direction, e) {
    e.stopPropagation();
    const list = sections
      .filter((s) => s.group_id === sec.group_id)
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

    const idx = list.findIndex((s) => s.id === sec.id);
    if (idx === -1) return;
    const neighbor = direction === 'up' ? list[idx - 1] : list[idx + 1];
    if (!neighbor) return;

    const currentOrder = sec.sort_order || 0;
    const neighborOrder = neighbor.sort_order || 0;
    const targetOrder = neighborOrder;
    const targetNeighborOrder = currentOrder === neighborOrder
      ? (direction === 'up' ? currentOrder + 1 : currentOrder - 1)
      : currentOrder;

    try {
      const [r1, r2] = await Promise.all([
        supabase.from('sections').update({ sort_order: targetOrder }).eq('id', sec.id),
        supabase.from('sections').update({ sort_order: targetNeighborOrder }).eq('id', neighbor.id),
      ]);
      if (r1.error) throw r1.error;
      if (r2.error) throw r2.error;
      fetchAllData();
    } catch {
      toast.error('Failed to reorder section');
    }
  }

  // ── CATEGORY ACTIONS (Middle & Right Panels) ────────────────
  function startNewCategory(parentId = null) {
    setSelectedCatId('new');
    const defaultItemType = parentId
      ? categories.find((c) => c.id === parentId)?.item_type || 'physical'
      : selectedSection?.name === 'Services'
      ? 'service'
      : selectedSection?.name === 'Meat'
      ? 'weighted'
      : 'physical';

    setCatForm({
      name: '',
      parent_id: parentId || '',
      item_type: defaultItemType,
      image_url: null,
      is_active: true,
      sort_order: sectionCategories.length + 1,
    });
    setCatImageFile(null);
  }

  async function saveCategoryForm(e) {
    e.preventDefault();
    if (!catForm.name.trim()) return toast.error('Category name is required');
    if (!selectedSectionId) return toast.error('Please select a section first');

    // Enforce image requirement for services
    const effectiveItemType = catForm.parent_id
      ? categories.find((c) => c.id === catForm.parent_id)?.item_type || catForm.item_type
      : catForm.item_type;

    const hasImage = Boolean(catForm.image_url || catImageFile);
    if (effectiveItemType === 'service' && !hasImage) {
      return toast.error('An image is strictly required for Service categories');
    }

    setCatSaving(true);
    try {
      let imageUrl = catForm.image_url;

      // Upload new image if provided
      if (catImageFile) {
        const uploadedUrl = await uploadImage(catImageFile);
        if (uploadedUrl) {
          // Delete old image if it was replaced
          if (catForm.image_url && catForm.image_url !== uploadedUrl) {
            deleteImage(catForm.image_url).catch(() => {});
          }
          imageUrl = uploadedUrl;
        }
      }

      const payload = {
        name: catForm.name.trim(),
        section_id: selectedSectionId,
        parent_id: catForm.parent_id || null,
        item_type: effectiveItemType,
        image_url: imageUrl,
        is_active: catForm.is_active,
        sort_order: parseInt(catForm.sort_order, 10) || 0,
      };

      if (selectedCatId === 'new') {
        const { data, error } = await supabase.from('categories').insert(payload).select().single();
        if (error) throw error;
        toast.success(`Category "${payload.name}" created`);
        setSelectedCatId(data.id);
      } else {
        const { error } = await supabase.from('categories').update(payload).eq('id', selectedCatId);
        if (error) throw error;
        toast.success(`Category "${payload.name}" updated`);
      }

      setCatImageFile(null);
      fetchAllData();
    } catch (err) {
      console.error('Save category error:', err);
      toast.error(err.message || 'Failed to save category');
    } finally {
      setCatSaving(false);
    }
  }

  async function handleRemoveCatImage() {
    if (catForm.image_url) {
      deleteImage(catForm.image_url).catch(() => {});
    }
    setCatForm((prev) => ({ ...prev, image_url: null }));
    setCatImageFile(null);
  }

  async function toggleCategoryActive(cat, e) {
    e.stopPropagation();
    const newActive = !cat.is_active;
    try {
      const { error } = await supabase.from('categories').update({ is_active: newActive }).eq('id', cat.id);
      if (error) throw error;
      toast.success(`${cat.name} ${newActive ? 'activated' : 'deactivated'}`);
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? { ...c, is_active: newActive } : c)));
    } catch (err) {
      toast.error(err.message || 'Failed to update status');
    }
  }

  async function moveCategoryOrder(cat, direction, e) {
    e.stopPropagation();
    const siblings = categories
      .filter((c) => c.section_id === cat.section_id && c.parent_id === cat.parent_id)
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

    const idx = siblings.findIndex((c) => c.id === cat.id);
    if (idx === -1) return;
    const neighbor = direction === 'up' ? siblings[idx - 1] : siblings[idx + 1];
    if (!neighbor) return;

    const currentOrder = cat.sort_order || 0;
    const neighborOrder = neighbor.sort_order || 0;
    const targetOrder = neighborOrder;
    const targetNeighborOrder = currentOrder === neighborOrder
      ? (direction === 'up' ? currentOrder + 1 : currentOrder - 1)
      : currentOrder;

    try {
      const [r1, r2] = await Promise.all([
        supabase.from('categories').update({ sort_order: targetOrder }).eq('id', cat.id),
        supabase.from('categories').update({ sort_order: targetNeighborOrder }).eq('id', neighbor.id),
      ]);
      if (r1.error) throw r1.error;
      if (r2.error) throw r2.error;
      fetchAllData();
    } catch {
      toast.error('Failed to reorder category');
    }
  }

  // ── CATEGORY DELETE DIALOG ──────────────────────────────────
  async function openDeleteDialog(cat, e) {
    e.stopPropagation();
    setDeletingCat(cat);
    setDeleteForm({
      directProductAction: 'unassign',
      directProductTargetId: '',
      subcategoryAction: 'move',
      subcategoryTargetParentId: '',
      orphanedProductAction: 'unassign',
      orphanedProductTargetId: '',
    });

    const [{ count: prodCount }, subs] = await Promise.all([
      supabase.from('products').select('id', { count: 'exact', head: true }).eq('category_id', cat.id),
      Promise.resolve(categories.filter((c) => c.parent_id === cat.id)),
    ]);

    setDirectProductCount(prodCount || 0);
    setSubCategories(subs);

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

      if (directProductCount > 0) {
        args.p_direct_product_action = deleteForm.directProductAction;
        if (deleteForm.directProductAction === 'move') {
          if (!deleteForm.directProductTargetId) {
            toast.error('Select a target category to move products into');
            setDeleting(false);
            return;
          }
          args.p_direct_product_target_id = deleteForm.directProductTargetId;
        }
      }

      if (subCategories.length > 0) {
        args.p_subcategory_action = deleteForm.subcategoryAction;
        if (deleteForm.subcategoryAction === 'move') {
          if (!deleteForm.subcategoryTargetParentId) {
            toast.error('Select a target parent category to move subcategories into');
            setDeleting(false);
            return;
          }
          args.p_subcategory_target_parent_id = deleteForm.subcategoryTargetParentId;
        }

        if (deleteForm.subcategoryAction === 'delete' && orphanedProductCount > 0) {
          args.p_orphaned_product_action = deleteForm.orphanedProductAction;
          if (deleteForm.orphanedProductAction === 'move') {
            if (!deleteForm.orphanedProductTargetId) {
              toast.error('Select a target category to move subcategory products into');
              setDeleting(false);
              return;
            }
            args.p_orphaned_product_target_id = deleteForm.orphanedProductTargetId;
          }
        }
      }

      const { data, error } = await supabase.rpc('admin_delete_category', args);
      if (error) throw error;

      if (data && data.length > 0) {
        deleteImages(data).catch(() => {});
      }

      toast.success(`"${deletingCat.name}" deleted`);
      if (selectedCatId === deletingCat.id) setSelectedCatId(null);
      setShowDeleteModal(false);
      setDeletingCat(null);
      fetchAllData();
    } catch (err) {
      console.error('Delete error:', err);
      toast.error(err.message || 'Failed to delete category');
    } finally {
      setDeleting(false);
    }
  }

  // Eligible move targets (same section, exclude category itself AND its descendants)
  const eligibleMoveTargets = useMemo(() => {
    if (!deletingCat) return [];
    const descendantIds = getDescendantIds(deletingCat.id, categories);
    return categories.filter(
      (c) =>
        c.section_id === deletingCat.section_id &&
        c.id !== deletingCat.id &&
        !descendantIds.has(c.id)
    );
  }, [deletingCat, categories, getDescendantIds]);

  const eligibleMoveParents = useMemo(() => {
    if (!deletingCat) return [];
    const descendantIds = getDescendantIds(deletingCat.id, categories);
    return categories.filter(
      (c) =>
        c.section_id === deletingCat.section_id &&
        c.id !== deletingCat.id &&
        !c.parent_id &&
        !descendantIds.has(c.id)
    );
  }, [deletingCat, categories, getDescendantIds]);

  // Eligible parent categories for right edit panel
  const eligibleParentsForEdit = useMemo(() => {
    if (!selectedSectionId) return [];
    const currentId = selectedCatId === 'new' ? null : selectedCatId;
    const descendantIds = currentId ? getDescendantIds(currentId, categories) : new Set();

    return categories.filter(
      (c) =>
        c.section_id === selectedSectionId &&
        !c.parent_id &&
        c.id !== currentId &&
        !descendantIds.has(c.id)
    );
  }, [selectedSectionId, selectedCatId, categories, getDescendantIds]);

  // Check if editing category currently has children (if so, it CANNOT become a subcategory)
  const categoryHasChildren = useMemo(() => {
    if (!selectedCatId || selectedCatId === 'new') return false;
    return categories.some((c) => c.parent_id === selectedCatId);
  }, [categories, selectedCatId]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Catalog Structure</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage customer-facing Groups, business Sections, Category Trees, and Theme Colors
          </p>
        </div>
        <button
          onClick={fetchAllData}
          className="btn-secondary btn-sm flex items-center gap-2 self-start"
          title="Refresh tree"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* 3-Column Layout: Left (Groups & Sections) | Middle (Category Tree) | Right (Edit Panel) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ── LEFT COLUMN: Groups > Sections (4 cols) ───────────────── */}
        <div className="lg:col-span-4 glass-card p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <FolderTree size={16} className="text-brand-600" />
                Groups & Sections
              </h2>
              <p className="text-[11px] text-slate-400">
                {groups.length} Customer Groups · {sections.length} Sections
              </p>
            </div>
          </div>

          {loading ? (
            <SkeletonTable columns={2} rows={8} />
          ) : (
            <div className="space-y-4 max-h-[720px] overflow-y-auto pr-1">
              {groups.map((group) => {
                const groupSections = sections.filter((s) => s.group_id === group.id);

                return (
                  <div key={group.id} className="border border-slate-200/80 rounded-xl overflow-hidden bg-slate-50/50">
                    {/* Group Header */}
                    <div className="p-3 bg-white border-b border-slate-200/60 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-brand-600" />
                        <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                          {group.name}
                        </span>
                        <span className="badge badge-neutral text-[10px] py-0 px-1.5 font-mono">
                          {groupSections.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openCreateSection(group.id)}
                        className="btn-ghost btn-sm p-1 text-brand-600 hover:bg-brand-50 rounded"
                        title="Add section under this group"
                      >
                        <Plus size={14} />
                      </button>
                    </div>

                    {/* Section Tiles under Group */}
                    <div className="p-2 space-y-1.5">
                      {groupSections.length === 0 ? (
                        <p className="text-[11px] text-slate-400 p-2 italic text-center">No sections in this group</p>
                      ) : (
                        groupSections.map((sec) => {
                          const isSelected = sec.id === selectedSectionId;

                          return (
                            <div
                              key={sec.id}
                              onClick={() => {
                                setSelectedSectionId(sec.id);
                                setSelectedCatId(null);
                              }}
                              className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between group ${
                                isSelected
                                  ? 'bg-white border-brand-500 shadow-sm ring-1 ring-brand-500/20'
                                  : 'bg-white/80 hover:bg-white border-slate-200/70'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {/* Theme color dot */}
                                <div
                                  className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/10 shadow-sm"
                                  style={{ backgroundColor: sec.theme_color || '#6366f1' }}
                                />
                                <div className="min-w-0">
                                  <p className={`text-xs font-semibold truncate ${isSelected ? 'text-brand-900' : 'text-slate-800'}`}>
                                    {sec.name}
                                  </p>
                                  <div className="flex items-center gap-2 text-[10px] text-slate-400">
                                    <span>icon: {sec.icon || 'default'}</span>
                                    <span>·</span>
                                    <span>order #{sec.sort_order}</span>
                                  </div>
                                </div>
                              </div>

                              {/* Controls */}
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => moveSectionOrder(sec, 'up', e)}
                                  className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100"
                                  title="Move up"
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => moveSectionOrder(sec, 'down', e)}
                                  className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100"
                                  title="Move down"
                                >
                                  <ArrowDown size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => toggleSectionActive(sec, e)}
                                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                                  title={sec.is_active ? 'Deactivate' : 'Activate'}
                                >
                                  {sec.is_active ? (
                                    <ToggleRight size={18} className="text-success-500" />
                                  ) : (
                                    <ToggleLeft size={18} className="text-slate-300" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditSection(sec);
                                  }}
                                  className="p-1 text-slate-400 hover:text-brand-600 rounded hover:bg-slate-100"
                                  title="Edit section & theme"
                                >
                                  <Pencil size={13} />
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
        </div>

        {/* ── MIDDLE COLUMN: Category Tree (4 cols) ────────────────── */}
        <div className="lg:col-span-4 glass-card p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-800">
                  {selectedSection?.name || 'Category Tree'}
                </h2>
                {selectedSection && (
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: selectedSection.theme_color || '#6366f1' }}
                  />
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                {sectionCategories.length} categories in selected section
              </p>
            </div>
            {selectedSection && (
              <button
                type="button"
                onClick={() => startNewCategory(null)}
                className="btn-primary btn-sm flex items-center gap-1.5 text-xs"
              >
                <Plus size={14} /> Add Category
              </button>
            )}
          </div>

          {!selectedSection ? (
            <p className="text-xs text-slate-400 text-center py-12">Select a section on the left</p>
          ) : sectionCategories.length === 0 ? (
            <EmptyState
              icon={Layers}
              title="No categories"
              description={`Create categories for "${selectedSection.name}" using the button above.`}
            />
          ) : (
            <div className="space-y-2 max-h-[720px] overflow-y-auto pr-1">
              {sectionCategories
                .filter((c) => !c.parent_id)
                .map((cat) => {
                  const children = sectionCategories.filter((sub) => sub.parent_id === cat.id);
                  const isSelected = selectedCatId === cat.id;

                  return (
                    <div key={cat.id} className="border border-slate-200/80 rounded-xl overflow-hidden bg-white shadow-2xs">
                      {/* Top-Level Category Row */}
                      <div
                        onClick={() => setSelectedCatId(cat.id)}
                        className={`p-3 flex items-center justify-between transition-colors cursor-pointer group ${
                          isSelected ? 'bg-brand-50/70 border-l-4 border-l-brand-600' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {cat.image_url ? (
                            <img
                              src={cat.image_url}
                              alt=""
                              className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 border border-slate-200">
                              <ImageIcon size={14} className="text-slate-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className={`text-xs font-bold truncate ${cat.is_active ? 'text-slate-800' : 'text-slate-400 line-through'}`}>
                                {cat.name}
                              </span>
                              <span className="badge badge-neutral text-[9px] py-0 px-1 font-mono uppercase">
                                {cat.item_type}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-400">
                              Order #{cat.sort_order}
                            </p>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => moveCategoryOrder(cat, 'up', e)}
                            className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-200/50"
                            title="Reorder up"
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => moveCategoryOrder(cat, 'down', e)}
                            className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-200/50"
                            title="Reorder down"
                          >
                            <ArrowDown size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startNewCategory(cat.id);
                            }}
                            className="p-1 text-brand-600 hover:bg-brand-50 rounded"
                            title="Add subcategory under this"
                          >
                            <Plus size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => toggleCategoryActive(cat, e)}
                            className="p-1 text-slate-400"
                            title={cat.is_active ? 'Deactivate' : 'Activate'}
                          >
                            {cat.is_active ? (
                              <ToggleRight size={17} className="text-success-500" />
                            ) : (
                              <ToggleLeft size={17} className="text-slate-300" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => openDeleteDialog(cat, e)}
                            className="p-1 text-danger-400 hover:text-danger-600 rounded hover:bg-danger-50"
                            title="Delete"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {/* Subcategories */}
                      {children.length > 0 && (
                        <div className="border-t border-slate-100 bg-slate-50/60 divide-y divide-slate-100 pl-4">
                          {children.map((sub) => {
                            const isSubSelected = selectedCatId === sub.id;

                            return (
                              <div
                                key={sub.id}
                                onClick={() => setSelectedCatId(sub.id)}
                                className={`p-2.5 flex items-center justify-between cursor-pointer transition-colors ${
                                  isSubSelected ? 'bg-brand-50/80 border-l-4 border-l-brand-600' : 'hover:bg-slate-100/70'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-slate-300 text-xs">└─</span>
                                  {sub.image_url ? (
                                    <img
                                      src={sub.image_url}
                                      alt=""
                                      className="w-6 h-6 rounded object-cover border border-slate-200 shrink-0"
                                    />
                                  ) : (
                                    <div className="w-6 h-6 rounded bg-slate-200/70 flex items-center justify-center shrink-0">
                                      <Tag size={10} className="text-slate-400" />
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <p className={`text-xs font-semibold truncate ${sub.is_active ? 'text-slate-700' : 'text-slate-400 line-through'}`}>
                                      {sub.name}
                                    </p>
                                    <span className="text-[9px] text-slate-400">Order #{sub.sort_order}</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => moveCategoryOrder(sub, 'up', e)}
                                    className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-200/50"
                                    title="Reorder up"
                                  >
                                    <ArrowUp size={11} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => moveCategoryOrder(sub, 'down', e)}
                                    className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-200/50"
                                    title="Reorder down"
                                  >
                                    <ArrowDown size={11} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => toggleCategoryActive(sub, e)}
                                    className="p-1 text-slate-400"
                                    title={sub.is_active ? 'Deactivate' : 'Activate'}
                                  >
                                    {sub.is_active ? (
                                      <ToggleRight size={16} className="text-success-500" />
                                    ) : (
                                      <ToggleLeft size={16} className="text-slate-300" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => openDeleteDialog(sub, e)}
                                    className="p-1 text-danger-400 hover:text-danger-600 rounded"
                                    title="Delete"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {/* ── RIGHT PANEL: Category Edit / Details (4 cols) ─────────── */}
        <div className="lg:col-span-4 glass-card p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-800">
                {selectedCatId === 'new' ? 'New Category' : selectedCategory ? `Edit: ${selectedCategory.name}` : 'Category Details'}
              </h2>
              <p className="text-[11px] text-slate-400">
                {selectedCatId ? 'Configure hierarchy, item type, and image' : 'Select a category to view or edit'}
              </p>
            </div>
            {selectedCatId && (
              <button
                type="button"
                onClick={() => setSelectedCatId(null)}
                className="btn-ghost btn-sm p-1 text-slate-400"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {!selectedCatId ? (
            <div className="text-center py-16 space-y-2">
              <FolderTree size={32} className="text-slate-300 mx-auto" />
              <p className="text-xs font-medium text-slate-500">No Category Selected</p>
              <p className="text-[11px] text-slate-400 max-w-[220px] mx-auto">
                Click any category on the tree or click "+ Add Category" to edit.
              </p>
            </div>
          ) : (
            <form onSubmit={saveCategoryForm} className="space-y-4">
              {/* Category Name */}
              <div>
                <label className="input-label">Category Name *</label>
                <input
                  type="text"
                  required
                  value={catForm.name}
                  onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                  placeholder="e.g. Cooking Oils, Mens Shoes"
                  className="input"
                />
              </div>

              {/* Parent Category Dropdown */}
              <div>
                <label className="input-label">Parent Category</label>
                {categoryHasChildren ? (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    This category has subcategories. It must remain a top-level category.
                  </p>
                ) : (
                  <select
                    value={catForm.parent_id}
                    onChange={(e) => setCatForm({ ...catForm, parent_id: e.target.value })}
                    className="select"
                  >
                    <option value="">None (Top-Level Category)</option>
                    {eligibleParentsForEdit.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} [{p.item_type}]
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Item Type */}
              <div>
                <label className="input-label">
                  Item Type * {catForm.parent_id && <span className="text-slate-400 font-normal">(Inherited from parent)</span>}
                </label>
                <select
                  disabled={Boolean(catForm.parent_id)}
                  value={catForm.parent_id ? (categories.find(c => c.id === catForm.parent_id)?.item_type || catForm.item_type) : catForm.item_type}
                  onChange={(e) => setCatForm({ ...catForm, item_type: e.target.value })}
                  className="select disabled:opacity-60 disabled:bg-slate-100"
                >
                  <option value="physical">Physical Goods (Grocery, Fashion, Electronics)</option>
                  <option value="weighted">Weighted / Meat (Price per weight/unit)</option>
                  <option value="menu">Menu / Food & Dining (Dishes & Portions)</option>
                  <option value="service">Service (Inquiry / Booking Form)</option>
                  <option value="vehicle_inquiry">Vehicle Inquiry (Showroom & Quotes)</option>
                </select>
              </div>

              {/* Category Image */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="input-label mb-0">
                    Category Image {catForm.item_type === 'service' && <span className="text-danger-500 font-bold">* Required for Services</span>}
                  </label>
                  {catForm.image_url && (
                    <button
                      type="button"
                      onClick={handleRemoveCatImage}
                      className="text-xs text-danger-500 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <ImageDropzone
                  mode="single"
                  value={catForm.image_url || ''}
                  pendingFiles={catImageFile ? [catImageFile] : []}
                  onFilesChange={(files) => setCatImageFile(files[0] || null)}
                  onRemoveExisting={handleRemoveCatImage}
                />
              </div>

              {/* Sort Order & Active Toggle */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="input-label">Sort Order</label>
                  <input
                    type="number"
                    value={catForm.sort_order}
                    onChange={(e) => setCatForm({ ...catForm, sort_order: e.target.value })}
                    className="input"
                  />
                </div>
                <div className="flex flex-col justify-end">
                  <label className="flex items-center gap-2 cursor-pointer p-2 rounded-lg hover:bg-slate-100">
                    <input
                      type="checkbox"
                      checked={catForm.is_active}
                      onChange={(e) => setCatForm({ ...catForm, is_active: e.target.checked })}
                      className="w-4 h-4 rounded text-brand-600 border-slate-300 focus:ring-brand-500"
                    />
                    <span className="text-xs font-semibold text-slate-700">Active</span>
                  </label>
                </div>
              </div>

              {/* Save Button */}
              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCatId(null)}
                  className="btn-secondary btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={catSaving}
                  className="btn-primary btn-sm min-w-[120px] flex items-center justify-center gap-2"
                >
                  {catSaving ? (
                    <>
                      <Loader2 size={13} className="animate-spin" /> Saving...
                    </>
                  ) : (
                    'Save Category'
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* ── MODAL: Create / Edit Section & Theme ───────────────────── */}
      <Modal
        isOpen={sectionModalOpen}
        onClose={() => setSectionModalOpen(false)}
        title={editingSection ? `Edit Section: ${editingSection.name}` : 'New Section'}
        size="md"
      >
        <form onSubmit={saveSection} className="space-y-4">
          <div>
            <label className="input-label">Section Name *</label>
            <input
              type="text"
              required
              value={sectionForm.name}
              onChange={(e) => setSectionForm({ ...sectionForm, name: e.target.value })}
              className="input"
              placeholder="e.g. Grocery & Essentials, Electronics"
            />
          </div>

          <div>
            <label className="input-label">Parent Group *</label>
            <select
              required
              value={sectionForm.group_id}
              onChange={(e) => setSectionForm({ ...sectionForm, group_id: e.target.value })}
              className="select"
            >
              <option value="" disabled>Select parent group</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.slug})
                </option>
              ))}
            </select>
          </div>

          {/* Theme Color (Color Picker + Hex code, saves explicitly on submit) */}
          <div>
            <label className="input-label">Theme Color</label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={sectionForm.theme_color}
                onChange={(e) => setSectionForm({ ...sectionForm, theme_color: e.target.value })}
                className="w-10 h-10 rounded-lg cursor-pointer bg-transparent border border-slate-200"
              />
              <input
                type="text"
                value={sectionForm.theme_color}
                onChange={(e) => setSectionForm({ ...sectionForm, theme_color: e.target.value })}
                className="input font-mono uppercase text-xs flex-1"
                placeholder="#6366F1"
              />
            </div>
          </div>

          {/* Icon Picker (Restricted to Supported Icons) */}
          <div>
            <label className="input-label">Icon Picker</label>
            <select
              value={sectionForm.icon}
              onChange={(e) => setSectionForm({ ...sectionForm, icon: e.target.value })}
              className="select"
            >
              {SUPPORTED_ICONS.map((ico) => (
                <option key={ico.id} value={ico.id}>
                  {ico.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="input-label">Sort Order</label>
              <input
                type="number"
                value={sectionForm.sort_order}
                onChange={(e) => setSectionForm({ ...sectionForm, sort_order: e.target.value })}
                className="input"
              />
            </div>
            <div className="flex flex-col justify-end">
              <label className="flex items-center gap-2 cursor-pointer p-2 rounded-lg hover:bg-slate-100">
                <input
                  type="checkbox"
                  checked={sectionForm.is_active}
                  onChange={(e) => setSectionForm({ ...sectionForm, is_active: e.target.checked })}
                  className="w-4 h-4 rounded text-brand-600 border-slate-300 focus:ring-brand-500"
                />
                <span className="text-xs font-semibold text-slate-700">Active</span>
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSectionModalOpen(false)}
              className="btn-secondary btn-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sectionSaving}
              className="btn-primary btn-sm min-w-[120px] flex items-center justify-center gap-2"
            >
              {sectionSaving ? (
                <>
                  <Loader2 size={13} className="animate-spin" /> Saving...
                </>
              ) : (
                'Save Section'
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* ── MODAL: Delete Category Dialog (Excludes descendants) ───── */}
      <Modal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title={`Delete Category: "${deletingCat?.name}"`}
        size="md"
      >
        <div className="space-y-4">
          <div className="p-3 bg-danger-50 border border-danger-200 rounded-xl text-danger-700 text-xs space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle size={14} /> Warning: Deleting Category
            </p>
            <p>
              Direct products attached: <strong>{directProductCount}</strong>.
              Subcategories attached: <strong>{subCategories.length}</strong> (with {orphanedProductCount} products).
            </p>
          </div>

          {/* 1. Direct products resolution */}
          {directProductCount > 0 && (
            <div className="space-y-2 border-t border-slate-100 pt-3">
              <label className="input-label text-xs">
                What should happen to the {directProductCount} direct product(s)?
              </label>
              <div className="flex gap-4 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="directProductAction"
                    value="unassign"
                    checked={deleteForm.directProductAction === 'unassign'}
                    onChange={(e) => setDeleteForm({ ...deleteForm, directProductAction: e.target.value })}
                  />
                  <span>Unassign (Leave category blank)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="directProductAction"
                    value="move"
                    checked={deleteForm.directProductAction === 'move'}
                    onChange={(e) => setDeleteForm({ ...deleteForm, directProductAction: e.target.value })}
                  />
                  <span>Move to another category</span>
                </label>
              </div>

              {deleteForm.directProductAction === 'move' && (
                <select
                  value={deleteForm.directProductTargetId}
                  onChange={(e) => setDeleteForm({ ...deleteForm, directProductTargetId: e.target.value })}
                  className="select text-xs mt-2"
                >
                  <option value="">Select target category (descendants excluded)...</option>
                  {eligibleMoveTargets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* 2. Subcategories resolution */}
          {subCategories.length > 0 && (
            <div className="space-y-2 border-t border-slate-100 pt-3">
              <label className="input-label text-xs">
                What should happen to the {subCategories.length} subcategory(s)?
              </label>
              <div className="flex gap-4 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="subcategoryAction"
                    value="move"
                    checked={deleteForm.subcategoryAction === 'move'}
                    onChange={(e) => setDeleteForm({ ...deleteForm, subcategoryAction: e.target.value })}
                  />
                  <span>Move to another top-level category</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="subcategoryAction"
                    value="delete"
                    checked={deleteForm.subcategoryAction === 'delete'}
                    onChange={(e) => setDeleteForm({ ...deleteForm, subcategoryAction: e.target.value })}
                  />
                  <span>Delete them too</span>
                </label>
              </div>

              {deleteForm.subcategoryAction === 'move' && (
                <select
                  value={deleteForm.subcategoryTargetParentId}
                  onChange={(e) => setDeleteForm({ ...deleteForm, subcategoryTargetParentId: e.target.value })}
                  className="select text-xs mt-2"
                >
                  <option value="">Select new parent category (descendants excluded)...</option>
                  {eligibleMoveParents.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowDeleteModal(false)}
              className="btn-secondary btn-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={executeDelete}
              className="btn-danger btn-sm min-w-[120px] flex items-center justify-center gap-2"
            >
              {deleting ? (
                <>
                  <Loader2 size={13} className="animate-spin" /> Deleting...
                </>
              ) : (
                'Confirm Delete'
              )}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
