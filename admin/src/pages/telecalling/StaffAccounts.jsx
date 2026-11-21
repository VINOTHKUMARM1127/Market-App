import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { Phone, Plus, Loader2, Shield } from 'lucide-react';

/**
 * Telecalling staff accounts — rule 4.7.
 * Create login, assign category scope via telecalling_access.
 * Scope enforced by RLS, not just UI.
 */
export default function StaffAccounts() {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '', selectedCategories: [] });
  const [accessMap, setAccessMap] = useState({});

  useEffect(() => {
    supabase.from('categories').select('id, name, section:sections(name)').order('name').then(({ data }) => setCategories(data || []));
    fetch();
  }, []);

  async function fetch() {
    setLoading(true);
    const { data: users } = await supabase.from('users').select('*').eq('role', 'telecalling').order('created_at', { ascending: false });
    setStaff(users || []);

    // Fetch access for all telecalling users
    const { data: access } = await supabase.from('telecalling_access').select('user_id, category_id, category:categories(name, section:sections(name))');
    const map = {};
    (access || []).forEach((a) => {
      if (!map[a.user_id]) map[a.user_id] = [];
      map[a.user_id].push(a);
    });
    setAccessMap(map);
    setLoading(false);
  }

  async function createStaff(e) {
    e.preventDefault();
    setCreateError(null);
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-staff-account', {
        body: {
          email: form.email,
          password: form.password,
          name: form.name,
          role: 'telecalling',
          selectedCategories: form.selectedCategories,
        },
      });

      if (error) {
        const result = await error.context?.json?.().catch(() => null);
        throw new Error(result?.error || 'Could not create the staff account. Check the details and try again.');
      }
      if (data?.error) throw new Error(data.error);
      setShowModal(false);
      setForm({ name: '', email: '', password: '', selectedCategories: [] });
      fetch();
    } catch (error) { setCreateError(error.message); } finally { setSaving(false); }
  }

  function toggleCategory(catId) {
    setForm((prev) => ({
      ...prev,
      selectedCategories: prev.selectedCategories.includes(catId)
        ? prev.selectedCategories.filter((id) => id !== catId)
        : [...prev.selectedCategories, catId],
    }));
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Telecalling Staff</h1>
          <p className="text-sm text-slate-500 mt-1">Category scope enforced by RLS, not just UI</p>
        </div>
        <button onClick={() => { setCreateError(null); setShowModal(true); }} className="btn-primary"><Plus size={16} /> Add Staff</button>
      </div>

      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={5} rows={5} /> : staff.length === 0 ? <EmptyState icon={Phone} title="No telecalling staff" /> : (
          <div className="divide-y divide-white/[0.04]">
            {staff.map((s) => (
              <div key={s.id} className="p-5 flex items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-brand-600/10 flex items-center justify-center shrink-0">
                  <Phone size={18} className="text-brand-400" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-slate-800">{s.name}</p>
                  <p className="text-xs text-slate-500">{s.email}</p>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(accessMap[s.id] || []).map((a) => (
                    <span key={a.category_id} className="badge badge-info">
                      {a.category?.section?.name ? `[${a.category.section.name}] ` : ''}{a.category?.name}
                    </span>
                  ))}
                  {!(accessMap[s.id]?.length) && <span className="text-xs text-slate-500">No categories assigned</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal isOpen={showModal} onClose={() => !saving && setShowModal(false)} title="Create Telecalling Account" size="lg">
        <form onSubmit={createStaff} className="space-y-4">
          <div><label className="input-label">Name *</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="input-label">Email *</label><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div><label className="input-label">Password *</label><input className="input" type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
          <div>
            <label className="input-label flex items-center gap-2"><Shield size={14} /> Category Scope</label>
            <p className="text-xs text-slate-500 mb-2">Select which categories this user can access. Enforced by RLS.</p>
            <div className="space-y-3 max-h-[260px] overflow-y-auto p-3 rounded-xl bg-slate-50 border border-slate-200">
              {Object.entries(
                categories.reduce((acc, c) => {
                  const secName = c.section?.name || 'General';
                  if (!acc[secName]) acc[secName] = [];
                  acc[secName].push(c);
                  return acc;
                }, {})
              ).map(([secName, cats]) => (
                <div key={secName} className="space-y-1.5">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider px-1">{secName}</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {cats.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 cursor-pointer p-2 rounded-lg hover:bg-slate-100 bg-white border border-slate-200/70 transition-colors">
                        <input
                          type="checkbox"
                          checked={form.selectedCategories.includes(c.id)}
                          onChange={() => toggleCategory(c.id)}
                          className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        />
                        <span className="text-xs font-medium text-slate-700 truncate">{c.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
          {createError && <p role="alert" className="text-sm text-red-700">{createError}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" disabled={saving} onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? <><Loader2 size={14} className="animate-spin" /> Creating...</> : 'Create Account'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}


