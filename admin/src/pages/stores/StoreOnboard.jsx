import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { useToast } from '../../components/ui/Toast';
import ZonePickerMap from '../../components/geography/ZonePickerMap';
import { ArrowLeft, Loader2, AlertTriangle } from 'lucide-react';

export default function StoreOnboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [sections, setSections] = useState([]);
  const [saving, setSaving] = useState(false);
  const [setLater, setSetLater] = useState(false);
  const [locationCenter, setLocationCenter] = useState(null);
  const [form, setForm] = useState({
    name: '', section_id: '', owner_name: '', owner_phone: '', owner_email: '',
    address: '', is_client_owned: false,
  });

  const [sectionGroups, setSectionGroups] = useState([]);

  useEffect(() => {
    supabase
      .from('section_groups')
      .select('id, name, sections(id, name, is_active)')
      .eq('is_active', true)
      .order('sort_order')
      .then(({ data }) => setSectionGroups(data || []));
  }, []);

  function updateForm(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const hasLocation = locationCenter && locationCenter[0] && locationCenter[1];
  const canSubmit = hasLocation || setLater;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit) {
      toast.error('Please set a pickup location or check "Set later" to continue.');
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.from('stores').insert({
        ...form,
        lat: hasLocation ? locationCenter[0] : null,
        lng: hasLocation ? locationCenter[1] : null,
        status: 'pending',
        fulfillment_mode: form.is_client_owned ? 'commission_only' : 'self_fulfilled',
      }).select().single();
      if (error) throw error;
      toast.success(`Store "${data.name}" created successfully.`);
      navigate(`/stores/${data.id}`);
    } catch (err) {
      toast.error(err.message || 'Failed to create store.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="btn-ghost btn-sm"><ArrowLeft size={16} /></button>
        <h1 className="text-xl font-bold text-slate-800">Onboard New Store</h1>
      </div>

      {/* Progress */}
      <div className="flex items-center gap-3">
        {[1, 2, 3].map((s) => (
          <div key={s} className="flex items-center gap-2 flex-1">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
              step >= s ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500 border border-slate-200'
            }`}>{s}</div>
            <span className={`text-xs ${step >= s ? 'text-slate-700' : 'text-slate-500'}`}>
              {s === 1 ? 'Owner Info' : s === 2 ? 'Store Info' : 'Location'}
            </span>
            {s < 3 && <div className={`flex-1 h-[2px] ${step > s ? 'bg-brand-600' : 'bg-surface-700'}`} />}
          </div>
        ))}
      </div>

      <form onSubmit={handleSubmit}>
        <div className="glass-card p-6 space-y-5">
          {step === 1 && (
            <>
              <h3 className="text-sm font-semibold text-slate-700">Owner Information</h3>
              <div><label className="input-label">Owner Name *</label><input className="input" required value={form.owner_name} onChange={(e) => updateForm('owner_name', e.target.value)} /></div>
              <div><label className="input-label">Phone *</label><input className="input" type="tel" required value={form.owner_phone} onChange={(e) => updateForm('owner_phone', e.target.value)} /></div>
              <div><label className="input-label">Email</label><input className="input" type="email" value={form.owner_email} onChange={(e) => updateForm('owner_email', e.target.value)} /></div>
              <div className="flex justify-end"><button type="button" onClick={() => setStep(2)} className="btn-primary">Next</button></div>
            </>
          )}
          {step === 2 && (
            <>
              <h3 className="text-sm font-semibold text-slate-700">Store Information</h3>
              <div><label className="input-label">Store Name *</label><input className="input" required value={form.name} onChange={(e) => updateForm('name', e.target.value)} /></div>
              <div><label className="input-label">Section *</label>
                <select className="select" required value={form.section_id} onChange={(e) => updateForm('section_id', e.target.value)}>
                  <option value="">Select section</option>
                  {sectionGroups.map((g) => (
                    <optgroup key={g.id} label={g.name}>
                      {(g.sections || []).filter((s) => s.is_active).map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div><label className="input-label">Address *</label><textarea className="input min-h-[80px]" required value={form.address} onChange={(e) => updateForm('address', e.target.value)} /></div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form.is_client_owned} onChange={(e) => updateForm('is_client_owned', e.target.checked)} className="w-4 h-4 rounded border-white/[0.2] bg-slate-100" />
                <span className="text-sm text-slate-600">Client-owned store</span>
              </label>
              <div className="flex justify-between">
                <button type="button" onClick={() => setStep(1)} className="btn-secondary">Back</button>
                <button type="button" onClick={() => setStep(3)} className="btn-primary">Next</button>
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <h3 className="text-sm font-semibold text-slate-700">Pickup Location</h3>
              <p className="text-xs text-slate-500">Click or drag the pin on the map to set the store's pickup location for delivery partners.</p>

              {!hasLocation && !setLater && (
                <div className="p-3 rounded-xl bg-warning-500/10 border border-warning-500/20 flex items-start gap-3">
                  <AlertTriangle size={18} className="text-warning-400 shrink-0 mt-0.5" />
                  <p className="text-sm text-warning-300">
                    <span className="font-semibold">Location required</span> — set a pickup location or check "Set later" below to continue.
                  </p>
                </div>
              )}

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <ZonePickerMap
                  center={locationCenter}
                  radiusKm={0}
                  onChange={({ lat, lng }) => setLocationCenter([lat, lng])}
                />
              </div>

              {/* Resolved coordinates */}
              {hasLocation && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-slate-500">Latitude</p>
                    <p className="text-sm font-mono text-slate-600">{locationCenter[0]?.toFixed(6)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Longitude</p>
                    <p className="text-sm font-mono text-slate-600">{locationCenter[1]?.toFixed(6)}</p>
                  </div>
                </div>
              )}

              {/* Set later opt-out */}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={setLater}
                  onChange={(e) => setSetLater(e.target.checked)}
                  className="w-4 h-4 rounded border-white/[0.2] bg-slate-100"
                />
                <span className="text-sm text-slate-600">Set later — I'll add the pickup location after creating the store</span>
              </label>

              <div className="flex justify-between">
                <button type="button" onClick={() => setStep(2)} className="btn-secondary">Back</button>
                <button type="submit" disabled={saving || !canSubmit} className="btn-primary">
                  {saving ? <><Loader2 size={16} className="animate-spin" /> Saving...</> : 'Create Store'}
                </button>
              </div>
            </>
          )}
        </div>
      </form>
    </div>
  );
}


