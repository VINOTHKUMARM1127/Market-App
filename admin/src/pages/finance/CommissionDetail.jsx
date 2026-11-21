import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { SkeletonDetailPage, ErrorState } from '../../components/ui/States';
import { ArrowLeft, DollarSign, Loader2 } from 'lucide-react';
import { format } from 'date-fns';

export default function CommissionDetail() {
  const { id } = useParams();
  const [agreement, setAgreement] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ rate: '', structure: '', status: '', reason: '' });
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);

  useEffect(() => { fetch(); }, [id]);

  async function fetch() {
    setLoading(true);
    setLoadError(null);
    const [agr, hist] = await Promise.all([
      supabase.from('commission_agreements').select('*, store:stores(name)').eq('id', id).single(),
      supabase.from('commission_history').select('*, changer:users!commission_history_changed_by_fkey(name)').eq('agreement_id', id).order('created_at', { ascending: false }),
    ]);
    if ((agr.error && agr.error.code !== 'PGRST116') || hist.error) setLoadError('Could not load commission details.');
    setAgreement(agr.data);
    setHistory(hist.data || []);
    if (agr.data) setForm({ rate: agr.data.rate, structure: agr.data.structure, status: agr.data.status, reason: '' });
    setLoading(false);
  }

  async function save() {
    setSaveError(null);
    const rate = Number(form.rate);
    if (!String(form.rate).trim() || !Number.isFinite(rate) || rate < 0 ||
        (form.structure === 'percentage' && rate > 100) || !form.reason.trim()) {
      setSaveError('Enter a valid rate and a reason for the change.');
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.rpc('update_commission_agreement', {
        p_id: id, p_rate: rate, p_structure: form.structure, p_status: form.status, p_reason: form.reason.trim(),
      });
      if (error) throw error;
      setEditing(false);
      await fetch();
    } catch (error) {
      setSaveError(error.message || 'Could not save the commission agreement.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <SkeletonDetailPage />;
  if (loadError) return <ErrorState message={loadError} onRetry={fetch} />;
  if (!agreement) return <p className="text-center text-slate-500 py-16">Not found</p>;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-4">
        <Link to="/finance/commissions" className="btn-ghost btn-sm"><ArrowLeft size={16} /></Link>
        <h1 className="text-xl font-bold text-slate-800">Commission — {agreement.store?.name}</h1>
      </div>

      <div className="glass-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-700">Agreement Details</h3>
          {!editing && <button onClick={() => { setSaveError(null); setEditing(true); }} className="btn-secondary btn-sm">Edit</button>}
        </div>
        {editing ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-4">
              <div><label className="input-label">Rate</label><input className="input" type="number" step="0.01" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} /></div>
              <div><label className="input-label">Structure</label>
                <select className="select" value={form.structure} onChange={(e) => setForm({ ...form, structure: e.target.value })}>
                  <option value="percentage">Percentage</option><option value="flat">Flat</option>
                </select>
              </div>
              <div><label className="input-label">Status</label>
                <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="active">Active</option><option value="paused">Paused</option><option value="terminated">Terminated</option>
                </select>
              </div>
            </div>
            <div><label className="input-label">Reason for change</label><textarea className="input min-h-[60px]" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Required for audit trail" /></div>
            {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
            <div className="flex justify-end gap-3">
              <button onClick={() => setEditing(false)} className="btn-secondary">Cancel</button>
              <button onClick={save} disabled={saving} className="btn-primary">{saving ? <Loader2 size={14} className="animate-spin" /> : 'Save'}</button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-4">
            <div><p className="text-xs text-slate-500">Rate</p><p className="text-lg font-bold text-slate-800">{agreement.structure === 'percentage' ? `${agreement.rate}%` : `₹${agreement.rate}`}</p></div>
            <div><p className="text-xs text-slate-500">Structure</p><p className="text-sm text-slate-700 capitalize">{agreement.structure}</p></div>
            <div><p className="text-xs text-slate-500">Status</p><StatusBadge status={agreement.status} /></div>
          </div>
        )}
      </div>

      <div className="glass-card p-6">
        <h3 className="text-sm font-semibold text-slate-700 mb-4">Change History</h3>
        {history.length === 0 ? <p className="text-sm text-slate-500 text-center py-8">No changes recorded</p> : (
          <div className="space-y-3">
            {history.map((h) => (
              <div key={h.id} className="p-3 rounded-xl bg-white/[0.02] text-sm">
                <p className="text-slate-700">Rate: {h.previous_rate} → {h.new_rate} | Status: {h.previous_status} → {h.new_status}</p>
                {h.change_reason && <p className="text-xs text-slate-500 mt-1">Reason: {h.change_reason}</p>}
                <p className="text-xs text-slate-500 mt-1">By {h.changer?.name || 'System'} • {format(new Date(h.created_at), 'dd MMM yyyy, HH:mm')}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


