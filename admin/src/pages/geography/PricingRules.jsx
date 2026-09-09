import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { DollarSign, Plus, Pencil, Trash2, Loader2 } from 'lucide-react';

/** Pricing Rules — per-zone, per-distance-slab (rule 4.5). Not a single formula. */
export default function PricingRules() {
  const [zones, setZones] = useState([]);
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeZone, setActiveZone] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ min_distance_km: 0, max_distance_km: 5, delivery_charge: 0, platform_fee_percent: 0 });

  useEffect(() => {
    supabase.from('delivery_zones').select('id, name').order('name').then(({ data }) => {
      setZones(data || []);
      if (data?.length > 0) setActiveZone(data[0].id);
    });
  }, []);

  useEffect(() => { if (activeZone) fetch(); }, [activeZone]);

  async function fetch() {
    setLoading(true);
    const { data } = await supabase.from('pricing_rules').select('*').eq('zone_id', activeZone).order('min_distance_km');
    setRules(data || []);
    setLoading(false);
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { zone_id: activeZone, min_distance_km: parseFloat(form.min_distance_km), max_distance_km: parseFloat(form.max_distance_km), delivery_charge: parseFloat(form.delivery_charge), platform_fee_percent: parseFloat(form.platform_fee_percent) };
      if (editing) { await supabase.from('pricing_rules').update(payload).eq('id', editing.id); }
      else { await supabase.from('pricing_rules').insert(payload); }
      setShowModal(false);
      setEditing(null);
      fetch();
    } catch (err) { console.error(err); } finally { setSaving(false); }
  }

  async function remove(id) {
    if (!confirm('Delete?')) return;
    await supabase.from('pricing_rules').delete().eq('id', id);
    fetch();
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Pricing Rules</h1>
          <p className="text-sm text-slate-500 mt-1">Per-zone, per-distance-slab pricing — no hardcoded formulas</p>
        </div>
        <button onClick={() => { setEditing(null); setForm({ min_distance_km: 0, max_distance_km: 5, delivery_charge: 0, platform_fee_percent: 0 }); setShowModal(true); }} className="btn-primary" disabled={!activeZone}><Plus size={16} /> Add Slab</button>
      </div>

      <div className="flex gap-2 flex-wrap">
        {zones.map((z) => (
          <button key={z.id} onClick={() => setActiveZone(z.id)} className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${activeZone === z.id ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>{z.name}</button>
        ))}
      </div>

      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={5} rows={5} /> : rules.length === 0 ? <EmptyState icon={DollarSign} title="No pricing rules" description="Add distance slabs for this zone." /> : (
          <table className="data-table">
            <thead><tr><th>Distance Range</th><th>Delivery Charge</th><th>Platform Fee %</th><th></th></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="text-sm text-slate-700">{r.min_distance_km} – {r.max_distance_km} km</td>
                  <td className="text-sm font-medium text-slate-700">₹{parseFloat(r.delivery_charge).toLocaleString('en-IN')}</td>
                  <td className="text-sm text-slate-600">{r.platform_fee_percent}%</td>
                  <td>
                    <div className="flex gap-1">
                      <button onClick={() => { setEditing(r); setForm({ min_distance_km: r.min_distance_km, max_distance_km: r.max_distance_km, delivery_charge: r.delivery_charge, platform_fee_percent: r.platform_fee_percent }); setShowModal(true); }} className="btn-ghost btn-sm"><Pencil size={12} /></button>
                      <button onClick={() => remove(r.id)} className="btn-ghost btn-sm text-danger-400"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Pricing Slab' : 'Add Pricing Slab'}>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div><label className="input-label">Min Distance (km)</label><input className="input" type="number" step="0.1" value={form.min_distance_km} onChange={(e) => setForm({ ...form, min_distance_km: e.target.value })} /></div>
            <div><label className="input-label">Max Distance (km)</label><input className="input" type="number" step="0.1" value={form.max_distance_km} onChange={(e) => setForm({ ...form, max_distance_km: e.target.value })} /></div>
          </div>
          <div><label className="input-label">Delivery Charge (₹)</label><input className="input" type="number" step="0.01" value={form.delivery_charge} onChange={(e) => setForm({ ...form, delivery_charge: e.target.value })} /></div>
          <div><label className="input-label">Platform Fee (%)</label><input className="input" type="number" step="0.01" value={form.platform_fee_percent} onChange={(e) => setForm({ ...form, platform_fee_percent: e.target.value })} /></div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? <Loader2 size={14} className="animate-spin" /> : editing ? 'Update' : 'Create'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}


