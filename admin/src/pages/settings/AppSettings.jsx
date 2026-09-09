import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { Settings, Plus, Pencil, Trash2, Loader2 } from 'lucide-react';

export default function AppSettings() {
  const [settings, setSettings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ key: '', value: '', description: '' });

  useEffect(() => { fetch(); }, []);

  async function fetch() {
    setLoading(true);
    const { data } = await supabase.from('app_settings').select('*').order('key');
    setSettings(data || []);
    setLoading(false);
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { key: form.key, value: JSON.parse(form.value), description: form.description };
      if (editing) { await supabase.from('app_settings').update(payload).eq('id', editing.id); }
      else { await supabase.from('app_settings').insert(payload); }
      setShowModal(false);
      setEditing(null);
      fetch();
    } catch (err) { console.error(err); alert('Invalid JSON value'); } finally { setSaving(false); }
  }

  async function remove(id) {
    if (!confirm('Delete?')) return;
    await supabase.from('app_settings').delete().eq('id', id);
    fetch();
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">App Settings</h1>
        <button onClick={() => { setEditing(null); setForm({ key: '', value: '', description: '' }); setShowModal(true); }} className="btn-primary"><Plus size={16} /> Add Setting</button>
      </div>
      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={5} rows={5} /> : settings.length === 0 ? <EmptyState icon={Settings} title="No settings" /> : (
          <table className="data-table">
            <thead><tr><th>Key</th><th>Value</th><th>Description</th><th></th></tr></thead>
            <tbody>
              {settings.map((s) => (
                <tr key={s.id}>
                  <td className="text-sm font-mono text-brand-400">{s.key}</td>
                  <td className="text-sm text-slate-700 font-mono max-w-[200px] truncate">{JSON.stringify(s.value)}</td>
                  <td className="text-sm text-slate-500">{s.description || '—'}</td>
                  <td>
                    <div className="flex gap-1">
                      <button onClick={() => { setEditing(s); setForm({ key: s.key, value: JSON.stringify(s.value, null, 2), description: s.description || '' }); setShowModal(true); }} className="btn-ghost btn-sm"><Pencil size={12} /></button>
                      <button onClick={() => remove(s.id)} className="btn-ghost btn-sm text-danger-400"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Setting' : 'Add Setting'}>
        <form onSubmit={save} className="space-y-4">
          <div><label className="input-label">Key *</label><input className="input font-mono" required value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} disabled={!!editing} /></div>
          <div><label className="input-label">Value (JSON) *</label><textarea className="input min-h-[80px] font-mono" required value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></div>
          <div><label className="input-label">Description</label><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? <Loader2 size={14} className="animate-spin" /> : editing ? 'Update' : 'Create'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}


