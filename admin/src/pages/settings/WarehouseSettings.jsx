import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { PageLoading } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import ZonePickerMap from '../../components/geography/ZonePickerMap';
import {
  AlertTriangle, MapPin, Save, Loader2, CheckCircle2
} from 'lucide-react';

export default function WarehouseSettings() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  
  const [adminStore, setAdminStore] = useState(null);
  
  const [locationCenter, setLocationCenter] = useState(null);
  const [address, setAddress] = useState('');

  // Original settings to check if they actually changed
  const [originalSettings, setOriginalSettings] = useState(null);

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    setLoading(true);
    try {
      // 1. Fetch admin store location
      const { data: storeData, error: storeError } = await supabase
        .from('stores')
        .select('lat, lng')
        .eq('is_admin_store', true)
        .maybeSingle();
        
      if (storeError) throw storeError;
      setAdminStore(storeData);

      // 2. Fetch app_settings fallback keys
      const { data: settingsData, error: settingsError } = await supabase
        .from('app_settings')
        .select('key, value')
        .in('key', ['warehouse_lat', 'warehouse_lng', 'warehouse_address']);
        
      if (settingsError) throw settingsError;

      const settingsMap = (settingsData || []).reduce((acc, row) => {
        acc[row.key] = row.value;
        return acc;
      }, {});

      const lat = typeof settingsMap.warehouse_lat === 'number' ? settingsMap.warehouse_lat : null;
      const lng = typeof settingsMap.warehouse_lng === 'number' ? settingsMap.warehouse_lng : null;
      const addr = typeof settingsMap.warehouse_address === 'string' ? settingsMap.warehouse_address : '';

      setOriginalSettings({ lat, lng, address: addr });

      if (lat !== null && lng !== null) {
        setLocationCenter([lat, lng]);
      } else {
        setLocationCenter(null);
      }
      setAddress(addr);

    } catch (err) {
      console.error('Failed to fetch warehouse settings:', err);
      toast.error('Failed to load settings');
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!locationCenter || !locationCenter[0] || !locationCenter[1]) {
      toast.error('Please select a location on the map');
      return;
    }

    setSaving(true);
    try {
      // Update each key individually
      const updates = [
        { key: 'warehouse_lat', value: locationCenter[0] },
        { key: 'warehouse_lng', value: locationCenter[1] },
        { key: 'warehouse_address', value: address || null }
      ];

      for (const update of updates) {
        const { error } = await supabase
          .from('app_settings')
          .update({ value: update.value })
          .eq('key', update.key);
          
        if (error) {
          // If update fails because row doesn't exist, try insert
          const { error: insertError } = await supabase
            .from('app_settings')
            .insert({ key: update.key, value: update.value, description: `Fallback pickup ${update.key.split('_')[1]} for Owner Stock orders` });
            
          if (insertError) throw insertError;
        }
      }

      setOriginalSettings({ lat: locationCenter[0], lng: locationCenter[1], address });
      toast.success('Warehouse location saved successfully');
    } catch (err) {
      console.error('Save error:', err);
      toast.error('Failed to save warehouse settings');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <PageLoading />;

  const hasAdminStorePin = adminStore && adminStore.lat !== null && adminStore.lng !== null;
  const hasFallbackPin = locationCenter && locationCenter[0] !== null && locationCenter[1] !== null;
  const isMissingConfiguration = !hasAdminStorePin && !hasFallbackPin;

  return (
    <div className="max-w-4xl space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Warehouse Location</h1>
          <p className="text-sm text-slate-500 mt-1">
            Fallback pickup location for Owner Stock orders.
          </p>
        </div>
      </div>

      {isMissingConfiguration && (
        <div className="p-4 rounded-xl bg-danger-500/10 border border-danger-500/20 flex items-start gap-3">
          <AlertTriangle size={20} className="text-danger-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-danger-700">Missing Pickup Location</p>
            <p className="text-sm text-danger-600 mt-1">
              Both the Admin Store's own pickup pin and this fallback location are unset. 
              <strong> Owner Stock orders will not be visible to self-serve delivery partners</strong> until one of these is configured. Please set the location below.
            </p>
          </div>
        </div>
      )}

      {hasAdminStorePin && (
        <div className="p-4 rounded-xl bg-brand-500/10 border border-brand-500/20 flex items-start gap-3">
          <CheckCircle2 size={20} className="text-brand-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-brand-700">Admin Store location is already set</p>
            <p className="text-sm text-brand-600 mt-1">
              The primary Admin Store has its own pickup pin configured. The system will use that pin for Owner Stock orders. The fallback location below will only be used if the Admin Store's pin is removed.
            </p>
          </div>
        </div>
      )}

      <div className="glass-card p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin size={18} className="text-brand-500" />
            <h3 className="text-base font-semibold text-slate-800">Default Warehouse Address</h3>
          </div>
          <button
            onClick={handleSave}
            disabled={saving}
            className="btn-primary"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            <span className="ml-2">{saving ? 'Saving…' : 'Save Location'}</span>
          </button>
        </div>

        <div>
          <label className="input-label">Address / Landmark</label>
          <input
            className="input max-w-lg"
            placeholder="e.g. Main Warehouse, Near Central Station"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>

        <div className="space-y-3">
          <label className="input-label">Map Pin Location</label>
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
            <ZonePickerMap
              center={locationCenter}
              radiusKm={0}
              onChange={({ lat, lng }) => setLocationCenter([lat, lng])}
            />
          </div>
          
          <div className="grid grid-cols-2 gap-4 max-w-sm">
            <div>
              <p className="text-xs text-slate-500">Latitude</p>
              <p className="text-sm font-mono text-slate-700">{locationCenter?.[0]?.toFixed(6) || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Longitude</p>
              <p className="text-sm font-mono text-slate-700">{locationCenter?.[1]?.toFixed(6) || '—'}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
