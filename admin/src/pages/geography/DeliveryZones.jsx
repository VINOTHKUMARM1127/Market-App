import { useState, useEffect, useRef } from 'react';
import supabase from '../../lib/supabase';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { MapPin, Plus, Pencil, Trash2, Loader2 } from 'lucide-react';
import ZonePickerMap from '../../components/geography/ZonePickerMap';

/**
 * Delivery Zones CRUD — rule 4.5: all values from DB, no hardcoding.
 * Uses Leaflet/OpenStreetMap for map visualization.
 */
export default function DeliveryZones() {
  const [zones, setZones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', center_lat: '', center_lng: '', radius_km: 5, is_active: true });

  useEffect(() => { fetch(); }, []);

  async function fetch() {
    setLoading(true);
    const { data } = await supabase.from('delivery_zones').select('*').order('name');
    setZones(data || []);
    setLoading(false);
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { name: form.name, center_lat: parseFloat(form.center_lat), center_lng: parseFloat(form.center_lng), radius_km: parseFloat(form.radius_km), is_active: form.is_active };
      if (editing) {
        await supabase.from('delivery_zones').update(payload).eq('id', editing.id);
      } else {
        await supabase.from('delivery_zones').insert(payload);
      }
      setShowModal(false);
      setEditing(null);
      fetch();
    } catch (err) { console.error(err); } finally { setSaving(false); }
  }

  async function remove(id) {
    if (!confirm('Delete this zone?')) return;
    await supabase.from('delivery_zones').delete().eq('id', id);
    fetch();
  }

  function openEdit(zone) {
    setEditing(zone);
    setForm({ name: zone.name, center_lat: zone.center_lat, center_lng: zone.center_lng, radius_km: zone.radius_km, is_active: zone.is_active });
    setShowModal(true);
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Delivery Zones</h1>
          <p className="text-sm text-slate-500 mt-1">All values stored in database — no code changes needed</p>
        </div>
        <button onClick={() => { setEditing(null); setForm({ name: '', center_lat: '', center_lng: '', radius_km: 5, is_active: true }); setShowModal(true); }} className="btn-primary"><Plus size={16} /> Add Zone</button>
      </div>

      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={6} rows={5} /> : zones.length === 0 ? <EmptyState icon={MapPin} title="No delivery zones" description="Add your first zone." /> : (
          <table className="data-table">
            <thead><tr><th>Name</th><th>Center</th><th>Radius (km)</th><th>Active</th><th></th></tr></thead>
            <tbody>
              {zones.map((z) => (
                <tr key={z.id}>
                  <td className="text-sm font-medium text-slate-700">{z.name}</td>
                  <td className="text-xs font-mono text-slate-500">{z.center_lat.toFixed(4)}, {z.center_lng.toFixed(4)}</td>
                  <td className="text-sm text-slate-700">{z.radius_km} km</td>
                  <td>{z.is_active ? <span className="badge badge-success">Yes</span> : <span className="badge badge-neutral">No</span>}</td>
                  <td>
                    <div className="flex gap-1">
                      <button onClick={() => openEdit(z)} className="btn-ghost btn-sm"><Pencil size={12} /></button>
                      <button onClick={() => remove(z.id)} className="btn-ghost btn-sm text-danger-400"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Zone' : 'Add Zone'} size="xl">
        <form onSubmit={save} className="space-y-4">
          <div><label className="input-label">Town / Area Name *</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>

          <ZonePickerMap
            center={form.center_lat && form.center_lng ? [parseFloat(form.center_lat), parseFloat(form.center_lng)] : [null, null]}
            radiusKm={parseFloat(form.radius_km) || 5}
            onChange={({ lat, lng, radiusKm: r }) => setForm({ ...form, center_lat: lat, center_lng: lng, radius_km: r })}
            otherZones={zones.filter((z) => z.id !== editing?.id)}
          />

          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="w-4 h-4 rounded border-white/[0.2] bg-surface-800" />
            <span className="text-sm text-slate-600">Active</span>
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? <Loader2 size={14} className="animate-spin" /> : editing ? 'Update' : 'Create'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}


