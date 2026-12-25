import { useState, useEffect } from 'react';
import { pricingIssues } from '../../lib/pricing';
import supabase from '../../lib/supabase';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { DollarSign, Plus, Pencil, Trash2, Loader2 } from 'lucide-react';

/** Pricing Rules — per-zone, per-distance-slab (rule 4.5). Not a single formula. */
export default function PricingRules() {
  const [zones, setZones] = useState([]);
  const [failure, setFailure] = useState('');
  const [refresh, reload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [activeZone, setActiveZone] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ min_distance_km: 0, max_distance_km: 5, delivery_charge: '', platform_fee_percent: '' });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailure('');
    supabase.from('delivery_zones').select('id,name,radius_km,pricing_rules(*)').order('name')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setFailure('Unable to load pricing.');
        else {
          setZones(data);
          setActiveZone(id => data.some(z => z.id === id) ? id : data[0]?.id);
        }
        setLoading(false);
      });
    return () => { active = false; };
  }, [refresh]);
  const rules = [...(zones.find(z => z.id === activeZone)?.pricing_rules ?? [])]
    .sort((a,b) => a.min_distance_km - b.min_distance_km);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { zone_id: activeZone, min_distance_km: parseFloat(form.min_distance_km), max_distance_km: parseFloat(form.max_distance_km), delivery_charge: parseFloat(form.delivery_charge), platform_fee_percent: parseFloat(form.platform_fee_percent) };
      if (payload.max_distance_km <= payload.min_distance_km ||
          rules.some(r => r.id !== editing?.id && r.is_active && payload.min_distance_km < r.max_distance_km && payload.max_distance_km > r.min_distance_km)) {
        window.alert('Enter a valid range without overlaps.'); return;
      }
      const query = supabase.from('pricing_rules');
      await (editing ? query.update(payload).eq('id', editing.id) : query.insert(payload)).throwOnError();
      setShowModal(false);
      setEditing(null);
      reload(n => n + 1);
    } catch (err) { window.alert(err.message); } finally { setSaving(false); }
  }

  async function remove(id) {
    if (!confirm('Delete?')) return;
    const { error } = await supabase.from('pricing_rules').delete().eq('id', id);
    if (error) { setFailure('Could not remove pricing.'); return; }
    reload(n => n + 1);
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Pricing Rules</h1>
          <p className="text-sm text-slate-500 mt-1">Per-zone, per-distance-slab pricing — no hardcoded formulas</p>
        </div>
        <button onClick={() => { setEditing(null); setForm({ min_distance_km: 0, max_distance_km: 5, delivery_charge: '', platform_fee_percent: '' }); setShowModal(true); }} className="btn-primary" disabled={!activeZone}><Plus size={16} /> Add Slab</button>
      </div>

      {failure && <p role="alert">{failure} <button onClick={() => reload(n => n + 1)}>Retry</button></p>}
      {!loading && zones.map(z => {
        const issues = pricingIssues(z, z.pricing_rules);
        return issues.length ? <p role="status" key={z.id} className="p-3 rounded-lg bg-amber-50 text-amber-900"><strong>{z.name}</strong> · {issues.join(' · ')}</p> : null;
      })}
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
            <div><label className="input-label">Min Distance (km)</label><input className="input" type="number" required min="0" step="0.1" value={form.min_distance_km} onChange={(e) => setForm({ ...form, min_distance_km: e.target.value })} /></div>
            <div><label className="input-label">Max Distance (km)</label><input className="input" type="number" required min="0" step="0.1" value={form.max_distance_km} onChange={(e) => setForm({ ...form, max_distance_km: e.target.value })} /></div>
          </div>
          <div><label className="input-label">Delivery Charge (₹)</label><input className="input" type="number" required min="0" step="0.01" value={form.delivery_charge} onChange={(e) => setForm({ ...form, delivery_charge: e.target.value })} /></div>
          <div><label className="input-label">Platform Fee (%)</label><input className="input" type="number" required min="0" step="0.01" value={form.platform_fee_percent} onChange={(e) => setForm({ ...form, platform_fee_percent: e.target.value })} /></div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? <Loader2 size={14} className="animate-spin" /> : editing ? 'Update' : 'Create'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}


