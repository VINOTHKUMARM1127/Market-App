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
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  async function sendSetup(email) {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + '/staff-setup',
      });
      if (error) throw error;
      setNotice('Password setup email requested for ' + email + '.');
    } catch {
      setNotice('Account exists, but the setup email failed. Use Send setup link to retry.');
    }
  }
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', selectedCategories: [] });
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
    setFailure('');
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-staff-account', {
        body: {
          email: form.email,
          password: crypto.randomUUID() + 'aA1!',
          name: form.name,
          role: 'telecalling',
          selectedCategories: form.selectedCategories,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      await sendSetup(form.email);
      setShowModal(false);
      setForm({ name: '', email: '', selectedCategories: [] });
      fetch();
    } catch { setFailure('Could not complete staff setup. Check the staff list before retrying.'); } finally { setSaving(false); }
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
        <button onClick={() => setShowModal(true)} className="btn-primary"><Plus size={16} /> Add Staff</button>
      </div>

      {notice && <div role="status">{notice}</div>}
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
                  <button className="btn-secondary" disabled={!s.email} onClick={() => sendSetup(s.email)}>Send setup link</button>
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

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Create Telecalling Account" size="lg">
        <form onSubmit={createStaff} className="space-y-4">
          <div><label className="input-label">Name *</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="input-label">Email *</label><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <p>Staff will receive a link to set their password.</p>
          {failure && <p role="alert">{failure}</p>}
          <div>
            <label className="input-label flex items-center gap-2"><Shield size={14} /> Category Scope</label>
            <p className="text-xs text-slate-500 mb-2">Select which categories this user can access. Enforced by RLS.</p>
            <div className="grid grid-cols-2 gap-2 max-h-[200px] overflow-y-auto p-3 rounded-xl bg-surface-800/50">
              {categories.map((c) => (
                <label key={c.id} className="flex items-center gap-2 cursor-pointer p-2 rounded-lg hover:bg-slate-100">
                  <input type="checkbox" checked={form.selectedCategories.includes(c.id)} onChange={() => toggleCategory(c.id)} className="w-4 h-4 rounded border-white/[0.2] bg-surface-800" />
                  <span className="text-sm text-slate-600">{c.section?.name ? `[${c.section.name}] ` : ''}{c.name}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? <><Loader2 size={14} className="animate-spin" /> Creating...</> : 'Create Account'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}


