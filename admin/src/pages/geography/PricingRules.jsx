import { useState, useEffect, useCallback, useRef } from 'react';
import supabase from '../../lib/supabase';
import { SkeletonTable, EmptyState, ErrorState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { DollarSign, Plus, Pencil, Trash2, Loader2 } from 'lucide-react';

/** Pricing Rules — per-zone, per-distance-slab (rule 4.5). Not a single formula. */
export default function PricingRules() {
  const toast = useToast();
  const request = useRef(0);
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [zones, setZones] = useState([]);
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeZone, setActiveZone] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ min_distance_km: 0, max_distance_km: 5, delivery_charge: 0, platform_fee_percent: 0 });

  async function loadZones() {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase.from('delivery_zones').select('id, name').order('name');
    if (error) {
      setLoadError('Could not load delivery zones.');
      setLoading(false);
      return;
    }
    setZones(data || []);
    setActiveZone(data?.[0]?.id ?? null);
    if (!data?.length) setLoading(false);
  }

  useEffect(() => { loadZones(); }, []);

  const fetchRules = useCallback(async () => {
    if (!activeZone) return;
    const requestId = ++request.current;
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase.from('pricing_rules').select('*').eq('zone_id', activeZone).order('min_distance_km');
    if (requestId !== request.current) return;
    setRules(error ? [] : data || []);
    if (error) setLoadError('Could not load pricing slabs.');
    setLoading(false);
  }, [activeZone]);

  useEffect(() => {
    fetchRules();
    return () => { request.current += 1; };
  }, [fetchRules]);

  async function save(e) {
    e.preventDefault();
    setSaveError(null);
    const min = Number(form.min_distance_km);
    const max = Number(form.max_distance_km);
    const charge = Number(form.delivery_charge);
    const fee = Number(form.platform_fee_percent);
    if (!Object.values(form).every((value) => String(value).trim() && Number.isFinite(Number(value))) ||
        min < 0 || max <= min || charge < 0 || fee < 0 || fee > 100) {
      setSaveError('Enter a valid distance range, a nonnegative charge, and a platform fee from 0 to 100%.');
      return;
    }
    setSaving(true);
    try {
      const payload = { zone_id: activeZone, min_distance_km: min, max_distance_km: max, delivery_charge: charge, platform_fee_percent: fee };
      const write = editing
        ? supabase.from('pricing_rules').update(payload).eq('id', editing.id)
        : supabase.from('pricing_rules').insert(payload);
      const { error } = await write.select('id').single();
      if (error) throw error;
      setShowModal(false);
      setEditing(null);
      await fetchRules();
    } catch (error) {
      setSaveError(error.message || 'Could not save this pricing slab.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(id) {
    if (!confirm('Delete this pricing slab?')) return;
    const { error } = await supabase.from('pricing_rules').delete().eq('id', id).select('id').single();
    if (error) {
      toast.error(error.message || 'Could not delete this pricing slab.');
      return;
    }
    await fetchRules();
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Pricing Rules</h1>
          <p className="text-sm text-slate-500 mt-1">Per-zone, per-distance-slab pricing — no hardcoded formulas</p>
        </div>
        <button onClick={() => { setSaveError(null); setEditing(null); setForm({ min_distance_km: 0, max_distance_km: 5, delivery_charge: 0, platform_fee_percent: 0 }); setShowModal(true); }} className="btn-primary" disabled={!activeZone || loading}><Plus size={16} /> Add Slab</button>
      </div>

      <div className="flex gap-2 flex-wrap">
        {zones.map((z) => (
          <button key={z.id} onClick={() => setActiveZone(z.id)} className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${activeZone === z.id ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>{z.name}</button>
        ))}
      </div>

      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={5} rows={5} /> : loadError ? (
          <ErrorState message={loadError} onRetry={activeZone ? fetchRules : loadZones} />
        ) : zones.length === 0 ? <EmptyState icon={DollarSign} title="No delivery zones" description="Create a delivery zone before adding pricing slabs." /> : rules.length === 0 ? <EmptyState icon={DollarSign} title="No pricing rules" description="Add distance slabs for this zone." /> : (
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
                      <button onClick={() => { setSaveError(null); setEditing(r); setForm({ min_distance_km: r.min_distance_km, max_distance_km: r.max_distance_km, delivery_charge: r.delivery_charge, platform_fee_percent: r.platform_fee_percent }); setShowModal(true); }} className="btn-ghost btn-sm"><Pencil size={12} /></button>
                      <button onClick={() => remove(r.id)} className="btn-ghost btn-sm text-danger-400"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal isOpen={showModal} onClose={() => !saving && setShowModal(false)} title={editing ? 'Edit Pricing Slab' : 'Add Pricing Slab'}>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div><label className="input-label">Min Distance (km)</label><input className="input" type="number" step="0.1" value={form.min_distance_km} onChange={(e) => setForm({ ...form, min_distance_km: e.target.value })} /></div>
            <div><label className="input-label">Max Distance (km)</label><input className="input" type="number" step="0.1" value={form.max_distance_km} onChange={(e) => setForm({ ...form, max_distance_km: e.target.value })} /></div>
          </div>
          <div><label className="input-label">Delivery Charge (₹)</label><input className="input" type="number" step="0.01" value={form.delivery_charge} onChange={(e) => setForm({ ...form, delivery_charge: e.target.value })} /></div>
          <div><label className="input-label">Platform Fee (%)</label><input className="input" type="number" step="0.01" value={form.platform_fee_percent} onChange={(e) => setForm({ ...form, platform_fee_percent: e.target.value })} /></div>
          {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" disabled={saving} onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? <Loader2 size={14} className="animate-spin" /> : editing ? 'Update' : 'Create'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}


