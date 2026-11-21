import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { uploadImage, deleteImage } from '../../lib/cloudflare';
import { Plus, Trash2, Edit2, ImageIcon } from 'lucide-react';
import { useToast } from '../../components/ui/Toast';
import ImageDropzone from '../../components/ui/ImageDropzone';
import { compressImage } from '../../lib/imageUtils';

export default function Banners() {
  const toast = useToast();
  const [banners, setBanners] = useState([]);
  const [sections, setSections] = useState([]);
  const [sectionGroups, setSectionGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState(null);
  
  // Form State
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [linkType, setLinkType] = useState('none');
  const [linkTarget, setLinkTarget] = useState('');
  const [targetLabel, setTargetLabel] = useState('');
  const [targetSearchQuery, setTargetSearchQuery] = useState('');
  const [targetResults, setTargetResults] = useState([]);
  const [searchingTargets, setSearchingTargets] = useState(false);
  const [sortOrder, setSortOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [imageFile, setImageFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    setLoading(true);
    const [bannersRes, groupsRes] = await Promise.all([
      supabase.from('banners').select('*, section:sections(id, name, theme_color)').order('sort_order'),
      supabase.from('section_groups').select('id, name, sections(id, name, theme_color, sort_order)').order('sort_order')
    ]);
    if (bannersRes.error) toast.error(bannersRes.error.message);
    else setBanners(bannersRes.data || []);
    
    if (groupsRes.error) {
      toast.error(groupsRes.error.message);
    } else {
      setSectionGroups(groupsRes.data || []);
      const allSecs = (groupsRes.data || []).flatMap(g => g.sections || []);
      setSections(allSecs);
    }
    setLoading(false);
  }

  // Live target search for categories, products, stores
  useEffect(() => {
    if (!['product', 'category', 'store'].includes(linkType)) {
      setTargetResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingTargets(true);
      try {
        if (linkType === 'category') {
          let q = supabase.from('categories').select('id, name, section:sections(name)').eq('is_active', true).limit(8);
          if (targetSearchQuery.trim()) q = q.ilike('name', `%${targetSearchQuery.trim()}%`);
          const { data } = await q;
          setTargetResults((data || []).map(c => ({ id: c.id, label: `${c.name} (${c.section?.name || 'Category'})` })));
        } else if (linkType === 'product') {
          let q = supabase.from('products').select('id, name, default_price, category:categories(name)').eq('is_active', true).limit(8);
          if (targetSearchQuery.trim()) q = q.ilike('name', `%${targetSearchQuery.trim()}%`);
          const { data } = await q;
          setTargetResults((data || []).map(p => ({ id: p.id, label: `${p.name} (₹${p.default_price || 0} · ${p.category?.name || ''})` })));
        } else if (linkType === 'store') {
          let q = supabase.from('stores').select('id, name, section:sections(name)').eq('status', 'approved').limit(8);
          if (targetSearchQuery.trim()) q = q.ilike('name', `%${targetSearchQuery.trim()}%`);
          const { data } = await q;
          setTargetResults((data || []).map(s => ({ id: s.id, label: `${s.name} (${s.section?.name || 'Store'})` })));
        }
      } catch (err) {
        console.error('Target search failed:', err);
      } finally {
        setSearchingTargets(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [linkType, targetSearchQuery]);

  function openModal(banner = null) {
    if (banner) {
      setEditingBanner(banner);
      setTitle(banner.title);
      setSubtitle(banner.subtitle || '');
      setSectionId(banner.section_id || '');
      setLinkType(banner.link_type || 'none');
      setLinkTarget(banner.link_target || '');
      setTargetLabel(banner.link_target ? `Selected ID: ${banner.link_target.substring(0, 8)}...` : '');
      setSortOrder(banner.sort_order.toString());
      setIsActive(banner.is_active);
    } else {
      setEditingBanner(null);
      setTitle('');
      setSubtitle('');
      setSectionId('');
      setLinkType('none');
      setLinkTarget('');
      setTargetLabel('');
      setSortOrder('0');
      setIsActive(true);
    }
    setTargetSearchQuery('');
    setTargetResults([]);
    setImageFile(null);
    setIsModalOpen(true);
  }

  async function saveBanner(e) {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Title is required');
      return;
    }
    if (!editingBanner && !imageFile) {
      toast.error('Image is required for new banners');
      return;
    }

    setUploading(true);
    try {
      let imageUrl = editingBanner?.image_url;
      if (imageFile) {
        // Compress and optimize the banner image before upload
        // Recommended dimensions: width 1200, height 500
        const compressedFile = await compressImage(imageFile, 1200, 800, 0.85);
        imageUrl = await uploadImage(compressedFile, 'banners');
        if (editingBanner?.image_url) {
          await deleteImage(editingBanner.image_url);
        }
      }

      const payload = {
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        image_url: imageUrl,
        section_id: sectionId || null,
        link_type: linkType,
        link_target: linkTarget.trim() || null,
        sort_order: parseInt(sortOrder) || 0,
        is_active: isActive
      };

      if (editingBanner) {
        const { error } = await supabase.from('banners').update(payload).eq('id', editingBanner.id);
        if (error) throw error;
        toast.success('Banner updated');
      } else {
        const { error } = await supabase.from('banners').insert(payload);
        if (error) throw error;
        toast.success('Banner created');
      }

      setIsModalOpen(false);
      fetchData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function deleteBanner(banner) {
    if (!window.confirm('Delete this banner?')) return;
    try {
      if (banner.image_url) {
        await deleteImage(banner.image_url);
      }
      const { error } = await supabase.from('banners').delete().eq('id', banner.id);
      if (error) throw error;
      toast.success('Banner deleted');
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function toggleActive(banner) {
    const { error } = await supabase.from('banners').update({ is_active: !banner.is_active }).eq('id', banner.id);
    if (error) toast.error(error.message);
    else fetchData();
  }

  if (loading) return <div className="p-8 text-center text-slate-500">Loading banners...</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">Banners</h1>
        <button onClick={() => openModal()} className="btn-primary flex items-center gap-2">
          <Plus size={18} /> Add Banner
        </button>
      </div>

      <div className="card overflow-hidden">
        <table className="data-table">
          <thead>
            <tr>
              <th>Image</th>
              <th>Details</th>
              <th>Section</th>
              <th>Link Type</th>
              <th>Order</th>
              <th>Status</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {banners.length === 0 ? (
              <tr><td colSpan="7" className="text-center py-8 text-slate-500">No banners found</td></tr>
            ) : banners.map((b) => (
              <tr key={b.id}>
                <td>
                  {b.image_url ? (
                    <img src={b.image_url} alt="banner" className="h-16 w-32 object-cover rounded-lg border border-slate-200" />
                  ) : (
                    <div className="h-16 w-32 bg-slate-100 rounded-lg flex items-center justify-center">
                      <ImageIcon className="text-slate-400" />
                    </div>
                  )}
                </td>
                <td>
                  <p className="font-medium text-slate-800">{b.title}</p>
                  {b.subtitle && <p className="text-xs text-slate-500">{b.subtitle}</p>}
                </td>
                <td>{b.section?.name || <span className="text-slate-400">All Sections</span>}</td>
                <td>
                  <span className="capitalize">{b.link_type}</span>
                  {b.link_type !== 'none' && <p className="text-xs text-slate-500 truncate max-w-[150px]" title={b.link_target}>{b.link_target}</p>}
                </td>
                <td>{b.sort_order}</td>
                <td>
                  <button onClick={() => toggleActive(b)} className={`badge ${b.is_active ? 'badge-success' : 'badge-danger'}`}>
                    {b.is_active ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="text-right">
                  <div className="flex justify-end gap-2">
                    <button onClick={() => openModal(b)} className="btn-ghost p-2 text-brand-600">
                      <Edit2 size={16} />
                    </button>
                    <button onClick={() => deleteBanner(b)} className="btn-ghost p-2 text-danger-600">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-slate-100">
              <h3 className="text-xl font-bold text-slate-800">{editingBanner ? 'Edit Banner' : 'New Banner'}</h3>
            </div>
            
            <form onSubmit={saveBanner} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Image</label>
                <ImageDropzone
                  mode="single"
                  value={editingBanner?.image_url || ''}
                  pendingFiles={imageFile ? [imageFile] : []}
                  onFilesChange={(files) => setImageFile(files[0] || null)}
                  onRemoveExisting={() => {
                    if (editingBanner) setEditingBanner({ ...editingBanner, image_url: null });
                  }}
                />
                <p className="mt-2 text-xs text-slate-500">
                  Recommended aspect ratio: 21:9 (e.g., 1200x514 px). Larger images will be automatically compressed to optimize app performance.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Title</label>
                  <input type="text" required value={title} onChange={e => setTitle(e.target.value)} className="input" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Subtitle (Optional)</label>
                  <input type="text" value={subtitle} onChange={e => setSubtitle(e.target.value)} className="input" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Section Assignment</label>
                  <select value={sectionId} onChange={e => setSectionId(e.target.value)} className="input">
                    <option value="">All Sections (Global)</option>
                    {sectionGroups.map(g => (
                      <optgroup key={g.id} label={g.name}>
                        {(g.sections || []).map(s => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Sort Order</label>
                  <input type="number" value={sortOrder} onChange={e => setSortOrder(e.target.value)} className="input" />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Link Type</label>
                <select
                  value={linkType}
                  onChange={e => {
                    setLinkType(e.target.value);
                    setLinkTarget('');
                    setTargetLabel('');
                    setTargetSearchQuery('');
                  }}
                  className="input"
                >
                  <option value="none">None (Display Only)</option>
                  <option value="category">Category</option>
                  <option value="product">Product</option>
                  <option value="store">Store</option>
                  <option value="external">External URL</option>
                </select>
              </div>

              {linkType === 'external' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">External URL *</label>
                  <input
                    type="url"
                    value={linkTarget}
                    onChange={e => setLinkTarget(e.target.value)}
                    className="input"
                    placeholder="https://example.com"
                    required
                  />
                </div>
              )}

              {['category', 'product', 'store'].includes(linkType) && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Select Target {linkType.charAt(0).toUpperCase() + linkType.slice(1)} *
                  </label>
                  {linkTarget ? (
                    <div className="flex items-center justify-between p-3 bg-brand-50 border border-brand-200 rounded-xl">
                      <div>
                        <p className="text-xs font-semibold text-brand-900">{targetLabel || 'Selected Target'}</p>
                        <p className="text-[10px] font-mono text-brand-700">{linkTarget}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setLinkTarget('');
                          setTargetLabel('');
                          setTargetSearchQuery('');
                        }}
                        className="btn-ghost btn-sm text-brand-700 hover:text-danger-600 text-xs"
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={targetSearchQuery}
                        onChange={e => setTargetSearchQuery(e.target.value)}
                        className="input"
                        placeholder={`Search ${linkType} by name...`}
                      />
                      <div className="border border-slate-200 rounded-xl max-h-44 overflow-y-auto divide-y divide-slate-100 bg-white shadow-sm">
                        {searchingTargets ? (
                          <p className="p-3 text-xs text-slate-400 text-center">Searching...</p>
                        ) : targetResults.length === 0 ? (
                          <p className="p-3 text-xs text-slate-400 text-center">
                            {targetSearchQuery ? 'No matches found' : `Type to search active ${linkType}s`}
                          </p>
                        ) : (
                          targetResults.map(item => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setLinkTarget(item.id);
                                setTargetLabel(item.label);
                              }}
                              className="w-full text-left p-2.5 hover:bg-slate-50 transition-colors flex items-center justify-between text-xs"
                            >
                              <span className="font-medium text-slate-700">{item.label}</span>
                              <span className="text-[10px] text-brand-600 font-semibold bg-brand-50 px-2 py-0.5 rounded">Select</span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                  {/* Hidden field to enforce required validation */}
                  <input type="text" className="sr-only" required value={linkTarget} onChange={() => {}} />
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <input type="checkbox" id="isActive" checked={isActive} onChange={e => setIsActive(e.target.checked)} className="w-4 h-4 text-brand-600 rounded border-slate-300 focus:ring-brand-500" />
                <label htmlFor="isActive" className="text-sm font-medium text-slate-700">Active (visible to customers)</label>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button type="button" onClick={() => setIsModalOpen(false)} className="btn-ghost">Cancel</button>
                <button type="submit" disabled={uploading} className="btn-primary min-w-[100px]">
                  {uploading ? 'Saving...' : 'Save Banner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
