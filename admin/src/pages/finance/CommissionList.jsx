import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { SkeletonTable, EmptyState, ErrorState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { DollarSign, Eye, Plus, Loader2 } from 'lucide-react';
import { format } from 'date-fns';

export default function CommissionList() {
  const toast = useToast();
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [allStores, setAllStores] = useState([]);
  const [storesLoading, setStoresLoading] = useState(false);
  const [storesError, setStoresError] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    store_id: '',
    rate: '',
    structure: 'percentage',
    effective_from: format(new Date(), 'yyyy-MM-dd')
  });

  useEffect(() => { fetch(); }, [statusFilter]);

  async function fetch() {
    setLoading(true);
    setLoadError(null);
    let query = supabase.from('commission_agreements').select('*, store:stores(name, fulfillment_mode, section:sections(name))').order('created_at', { ascending: false });
    if (statusFilter) query = query.eq('status', statusFilter);
    const { data, error } = await query;
    if (error) setLoadError(error.message || 'Could not load commission agreements.');
    else setStores(data || []);
    setLoading(false);
  }

  async function openNewAgreementModal() {
    setForm({
      store_id: '',
      rate: '',
      structure: 'percentage',
      effective_from: format(new Date(), 'yyyy-MM-dd')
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

  async function handleCreateAgreement() {
    if (!form.store_id || !form.rate || !form.effective_from) {
      toast.error('Please fill in all required fields.');
      return;
    }
    
    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('create_commission_agreement', {
        p_store_id: form.store_id,
        p_rate: parseFloat(form.rate),
        p_structure: form.structure,
        p_effective_from: form.effective_from
      });

      if (error) throw error;
      
      toast.success('Commission agreement created successfully.');
      setShowModal(false);
      fetch(); // Refresh list
    } catch (err) {
      toast.error(err.message || 'Failed to create agreement.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">Commissions</h1>
        <button onClick={openNewAgreementModal} className="btn-primary">
          <Plus size={16} />
          <span>New Agreement</span>
        </button>
      </div>
      <div className="glass-card p-4">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="select min-w-[140px]">
          <option value="">All</option><option value="active">Active</option><option value="paused">Paused</option><option value="terminated">Terminated</option>
        </select>
      </div>
      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={8} rows={5} /> : loadError ? <ErrorState message={loadError} onRetry={fetch} /> : stores.length === 0 ? <EmptyState icon={DollarSign} title="No commission agreements" /> : (
          <table className="data-table">
            <thead><tr><th>Store</th><th>Section</th><th>Mode</th><th>Rate</th><th>Structure</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {stores.map((a) => (
                <tr key={a.id}>
                  <td className="text-sm text-slate-700">{a.store?.name}</td>
                  <td className="text-sm text-slate-500">{a.store?.section?.name}</td>
                  <td><StatusBadge status={a.store?.fulfillment_mode} /></td>
                  <td className="text-sm font-medium text-slate-700">{a.structure === 'percentage' ? `${a.rate}%` : `₹${a.rate}`}</td>
                  <td className="text-sm text-slate-500 capitalize">{a.structure}</td>
                  <td><StatusBadge status={a.status} /></td>
                  <td><Link to={`/finance/commissions/${a.id}`} className="btn-ghost btn-sm"><Eye size={14} /></Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="New Commission Agreement">
        <div className="space-y-4">
          <div>
            <label className="input-label">Store</label>
            <select
              className="select"
              value={form.store_id}
              onChange={(e) => setForm({ ...form, store_id: e.target.value })}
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
              <label className="input-label">Commission Rate</label>
              <input
                type="number"
                step="0.01"
                className="input"
                placeholder="e.g. 5"
                value={form.rate}
                onChange={(e) => setForm({ ...form, rate: e.target.value })}
              />
            </div>
            <div>
              <label className="input-label">Structure</label>
              <select
                className="select"
                value={form.structure}
                onChange={(e) => setForm({ ...form, structure: e.target.value })}
              >
                <option value="percentage">Percentage (%)</option>
                <option value="flat">Flat Amount (₹)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="input-label">Effective From</label>
            <input
              type="date"
              className="input"
              value={form.effective_from}
              onChange={(e) => setForm({ ...form, effective_from: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button onClick={() => setShowModal(false)} className="btn-secondary" disabled={submitting}>
              Cancel
            </button>
            <button onClick={handleCreateAgreement} className="btn-primary" disabled={submitting || storesLoading || !allStores.length}>
              {submitting ? <Loader2 size={16} className="animate-spin" /> : 'Create Agreement'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}


