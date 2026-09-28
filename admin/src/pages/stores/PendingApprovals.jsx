import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { StatusBadge, SectionBadge } from '../../components/shared/StatusBadge';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { Store, CheckCircle2, XCircle, Loader2, AlertTriangle, MapPin } from 'lucide-react';
import { format } from 'date-fns';

export default function PendingApprovals() {
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rejectModal, setRejectModal] = useState(false);
  const [selectedStore, setSelectedStore] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [processing, setProcessing] = useState(false);

  useEffect(() => { fetchPending(); }, []);

  async function fetchPending() {
    setLoading(true);
    const { data, error } = await supabase
      .from('stores')
      .select('*, section:sections(name), owner:users(email)')
      .eq('status', 'pending')
      .eq('is_admin_store', false)
      .order('created_at', { ascending: true });
    setStores(data || []);
    setLoading(false);
  }

  async function approveStore(storeId) {
    setProcessing(true);
    try {
      const { error } = await supabase.from('stores').update({ status: 'approved' }).eq('id', storeId);
      if (error) throw error;
      // TODO: Send approval email via Resend Edge Function
      fetchPending();
    } catch (err) {
      console.error('Failed to approve:', err);
    } finally {
      setProcessing(false);
    }
  }

  async function rejectStore() {
    if (!selectedStore || !rejectReason.trim()) return;
    setProcessing(true);
    try {
      const { error } = await supabase.from('stores').update({
        status: 'rejected',
        rejection_reason: rejectReason,
      }).eq('id', selectedStore.id);
      if (error) throw error;
      // TODO: Send rejection email via Resend Edge Function
      setRejectModal(false);
      setRejectReason('');
      fetchPending();
    } catch (err) {
      console.error('Failed to reject:', err);
    } finally {
      setProcessing(false);
    }
  }

  if (loading) return <SkeletonTable columns={5} rows={5} />;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Store Approvals</h1>
        <p className="text-sm text-slate-500 mt-1">{stores.length} pending approval{stores.length !== 1 ? 's' : ''}</p>
      </div>

      <div className="glass-card overflow-hidden">
        {stores.length === 0 ? (
          <EmptyState icon={Store} title="No pending approvals" description="All stores have been reviewed." />
        ) : (
          <div className="divide-y divide-white/[0.04]">
            {stores.map((store) => (
              <div key={store.id} className="p-5 flex items-center gap-6 hover:bg-slate-50 transition-colors">
                <div className="w-12 h-12 rounded-xl bg-brand-600/10 border border-brand-500/20 flex items-center justify-center shrink-0">
                  <Store size={20} className="text-brand-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-800">{store.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {store.owner_name} • {store.owner_phone} • {store.owner_email || store.owner?.email || 'No email'} • {store.section?.name}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{store.address}</p>
                  {store.fulfillment_mode === 'self_fulfilled' && (!store.lat || !store.lng) && (
                    <div className="inline-flex items-center gap-1.5 px-2 py-1 mt-2 rounded-md bg-warning-500/10 border border-warning-500/20 text-[10px] font-medium text-warning-400">
                      <AlertTriangle size={12} />
                      No Pickup Pin
                    </div>
                  )}
                </div>
                <span className="text-xs text-slate-500 shrink-0">
                  {format(new Date(store.created_at), 'dd MMM yyyy')}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => approveStore(store.id)}
                    disabled={processing || (store.fulfillment_mode === 'self_fulfilled' && (!store.lat || !store.lng))}
                    className="btn-success btn-sm"
                    title={store.fulfillment_mode === 'self_fulfilled' && (!store.lat || !store.lng) ? "Self-fulfilled stores must have a pickup location set before approval" : "Approve Store"}
                  >
                    <CheckCircle2 size={14} /> Approve
                  </button>
                  <button
                    onClick={() => { setSelectedStore(store); setRejectModal(true); }}
                    className="btn-danger btn-sm"
                  >
                    <XCircle size={14} /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal isOpen={rejectModal} onClose={() => setRejectModal(false)} title="Reject Store">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Rejecting: <span className="font-medium text-slate-800">{selectedStore?.name}</span></p>
          <div>
            <label className="input-label">Reason (required)</label>
            <textarea
              className="input min-h-[100px]"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Provide a reason for rejection..."
              required
            />
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setRejectModal(false)} className="btn-secondary">Cancel</button>
            <button onClick={rejectStore} disabled={!rejectReason.trim() || processing} className="btn-danger">
              {processing ? <Loader2 size={14} className="animate-spin" /> : 'Reject'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}


