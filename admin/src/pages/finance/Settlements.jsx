import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { SkeletonTable, EmptyState, ErrorState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { DollarSign, CheckCircle2, Loader2, Plus } from 'lucide-react';
import { format } from 'date-fns';

/**
 * Settlements — monthly payout batches, nets on payable_to direction.
 * Mark-as-paid is a manual status flip only (no real bank transfer).
 */
export default function Settlements() {
  const { profile } = useAuth();
  const toast = useToast();
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [markingPaid, setMarkingPaid] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');

  // Generate settlement modal state
  const [showModal, setShowModal] = useState(false);
  const [allStores, setAllStores] = useState([]);
  const [storesLoading, setStoresLoading] = useState(false);
  const [storesError, setStoresError] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [genForm, setGenForm] = useState({
    store_id: '',
    period_start: '',
    period_end: format(new Date(), 'yyyy-MM-dd')
  });

  useEffect(() => { fetchSettlements(); }, [statusFilter]);

  async function fetchSettlements() {
    setLoading(true);
    setLoadError(null);
    let query = supabase.from('settlements').select('*, store:stores(name)').order('created_at', { ascending: false });
    if (statusFilter) query = query.eq('status', statusFilter);
    const { data, error } = await query;
    if (error) setLoadError(error.message || 'Could not load settlements.');
    else setSettlements(data || []);
    setLoading(false);
  }

  async function markAsPaid(id) {
    if (markingPaid) return;
    setMarkingPaid(id);
    try {
      const { error } = await supabase.from('settlements')
        .update({ status: 'paid', paid_at: new Date().toISOString(), paid_by: profile.id })
        .eq('id', id).eq('status', 'pending').select('id').single();
      if (error) throw error;
      toast.success('Settlement marked as paid.');
      await fetchSettlements();
    } catch (error) {
      toast.error(error.message || 'Could not mark the settlement as paid.');
    } finally {
      setMarkingPaid(null);
    }
  }

  async function openGenerateModal() {
    // Default period_start to the 1st of the current month
    const now = new Date();
    const firstOfMonth = format(new Date(now.getFullYear(), now.getMonth(), 1), 'yyyy-MM-dd');
    setGenForm({
      store_id: '',
      period_start: firstOfMonth,
      period_end: format(now, 'yyyy-MM-dd')
    });
    setShowModal(true);
    await loadApprovedStores();
  }

  async function loadApprovedStores() {
    setStoresError(null);
    setStoresLoading(true);
    setAllStores([]);
    const { data, error } = await supabase.from('stores').select('id, name').eq('status', 'approved').order('name');
    if (error) setStoresError(error.message || 'Could not load approved stores.');
    else setAllStores(data || []);
    setStoresLoading(false);
  }

  async function handleGenerateSettlement() {
    if (!genForm.store_id || !genForm.period_start || !genForm.period_end) {
      toast.error('Please fill in all required fields.');
      return;
    }

    if (genForm.period_start > genForm.period_end) {
      toast.error('The period end must be on or after the start.');
      return;
    }
    setGenerating(true);
    try {
      const { error } = await supabase.rpc('generate_settlement', {
        p_store_id: genForm.store_id,
        p_period_start: genForm.period_start,
        p_period_end: genForm.period_end
      });

      if (error) throw error;

      toast.success('Settlement generated successfully.');
      setShowModal(false);
      fetchSettlements();
    } catch (err) {
      toast.error(err.message || 'Failed to generate settlement.');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">Settlements</h1>
        <button onClick={openGenerateModal} className="btn-primary">
          <Plus size={16} />
          <span>Generate Settlement</span>
        </button>
      </div>
      <div className="glass-card p-4">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="select min-w-[140px]">
          <option value="">All</option><option value="pending">Pending</option><option value="paid">Paid</option>
        </select>
      </div>
      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={9} rows={5} /> : loadError ? <ErrorState message={loadError} onRetry={fetchSettlements} /> : settlements.length === 0 ? <EmptyState icon={DollarSign} title="No settlements" /> : (
          <table className="data-table">
            <thead><tr><th>Store</th><th>Period</th><th>Platform Owed</th><th>Store Owed</th><th>Net</th><th>Orders</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {settlements.map((s) => (
                <tr key={s.id}>
                  <td className="text-sm text-slate-700">{s.store?.name}</td>
                  <td className="text-xs text-slate-500">{format(new Date(s.period_start), 'dd MMM')} – {format(new Date(s.period_end), 'dd MMM yyyy')}</td>
                  <td className="text-sm text-slate-700">₹{parseFloat(s.total_commission_platform).toLocaleString('en-IN')}</td>
                  <td className="text-sm text-slate-700">₹{parseFloat(s.total_commission_store).toLocaleString('en-IN')}</td>
                  <td className={`text-sm font-bold ${parseFloat(s.net_amount) >= 0 ? 'text-success-400' : 'text-danger-400'}`}>₹{parseFloat(s.net_amount).toLocaleString('en-IN')}</td>
                  <td className="text-sm text-slate-500">{s.total_orders}</td>
                  <td><StatusBadge status={s.status} /></td>
                  <td>
                    {s.status === 'pending' && (
                      <button onClick={() => markAsPaid(s.id)} disabled={Boolean(markingPaid)} className="btn-success btn-sm"><CheckCircle2 size={14} /> Mark Paid</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Generate Settlement Modal */}
      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Generate Settlement">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            This will collect all <strong>accrued</strong> commission rows for the selected store
            within the date range, create a settlement record, and mark those commissions
            as <strong>settled</strong>.
          </p>

          <div>
            <label className="input-label">Store</label>
            <select
              className="select"
              value={genForm.store_id}
              onChange={(e) => setGenForm({ ...genForm, store_id: e.target.value })}
            >
              <option value="">{storesLoading ? 'Loading stores…' : 'Select a store...'}</option>
              {allStores.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            {storesError && <p role="alert" className="text-sm text-red-700">
              {storesError} <button type="button" className="btn-ghost btn-sm" onClick={loadApprovedStores}>Retry</button>
            </p>}
            {!storesLoading && !storesError && allStores.length === 0 && <p className="text-sm text-slate-500">No approved stores.</p>}

          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="input-label">Period Start</label>
              <input
                type="date"
                className="input"
                value={genForm.period_start}
                onChange={(e) => setGenForm({ ...genForm, period_start: e.target.value })}
              />
            </div>
            <div>
              <label className="input-label">Period End</label>
              <input
                type="date"
                className="input"
                value={genForm.period_end}
                onChange={(e) => setGenForm({ ...genForm, period_end: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button onClick={() => setShowModal(false)} className="btn-secondary" disabled={generating}>
              Cancel
            </button>
            <button onClick={handleGenerateSettlement} className="btn-primary" disabled={generating || storesLoading || !allStores.length}>
              {generating ? <Loader2 size={16} className="animate-spin" /> : 'Generate'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}


