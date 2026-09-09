import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { Wrench, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { format } from 'date-fns';

export default function ServiceProviderApprovals() {
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rejectModal, setRejectModal] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [processing, setProcessing] = useState(false);

  useEffect(() => { fetchPending(); }, []);

  async function fetchPending() {
    setLoading(true);
    const { data, error } = await supabase
      .from('service_providers')
      .select('*, owner:users(email), service_provider_categories(category:categories(name))')
      .eq('status', 'pending')
      .order('created_at', { ascending: true });
    setProviders(data || []);
    setLoading(false);
  }

  async function approveProvider(providerId) {
    setProcessing(true);
    try {
      const { error } = await supabase.from('service_providers').update({ status: 'approved' }).eq('id', providerId);
      if (error) throw error;
      fetchPending();
    } catch (err) {
      console.error('Failed to approve:', err);
    } finally {
      setProcessing(false);
    }
  }

  async function rejectProvider() {
    if (!selectedProvider || !rejectReason.trim()) return;
    setProcessing(true);
    try {
      const { error } = await supabase.from('service_providers').update({
        status: 'rejected',
        rejection_reason: rejectReason,
      }).eq('id', selectedProvider.id);
      if (error) throw error;
      setRejectModal(false);
      setRejectReason('');
      fetchPending();
    } catch (err) {
      console.error('Failed to reject:', err);
    } finally {
      setProcessing(false);
    }
  }

  function getCategoryNames(provider) {
    return (provider.service_provider_categories || [])
      .map(spc => spc.category?.name)
      .filter(Boolean);
  }

  if (loading) return <SkeletonTable columns={5} rows={5} />;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Service Provider Approvals</h1>
        <p className="text-sm text-slate-500 mt-1">{providers.length} pending approval{providers.length !== 1 ? 's' : ''}</p>
      </div>

      <div className="glass-card overflow-hidden">
        {providers.length === 0 ? (
          <EmptyState icon={Wrench} title="No pending approvals" description="All service providers have been reviewed." />
        ) : (
          <div className="divide-y divide-white/[0.04]">
            {providers.map((provider) => {
              const categories = getCategoryNames(provider);
              return (
                <div key={provider.id} className="p-5 flex items-center gap-6 hover:bg-slate-50 transition-colors">
                  <div className="w-12 h-12 rounded-xl bg-brand-600/10 border border-brand-500/20 flex items-center justify-center shrink-0">
                    <Wrench size={20} className="text-brand-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800">{provider.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {provider.phone} • {provider.owner?.email || 'No email'}
                    </p>
                    {categories.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {categories.map((name) => (
                          <span key={name} className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-brand-600/10 text-brand-600 border border-brand-500/20">
                            {name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="text-xs text-slate-500 shrink-0">
                    {format(new Date(provider.created_at), 'dd MMM yyyy')}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => approveProvider(provider.id)}
                      disabled={processing}
                      className="btn-success btn-sm"
                    >
                      <CheckCircle2 size={14} /> Approve
                    </button>
                    <button
                      onClick={() => { setSelectedProvider(provider); setRejectModal(true); }}
                      className="btn-danger btn-sm"
                    >
                      <XCircle size={14} /> Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal isOpen={rejectModal} onClose={() => setRejectModal(false)} title="Reject Service Provider">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Rejecting: <span className="font-medium text-slate-800">{selectedProvider?.name}</span></p>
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
            <button onClick={rejectProvider} disabled={!rejectReason.trim() || processing} className="btn-danger">
              {processing ? <Loader2 size={14} className="animate-spin" /> : 'Reject'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
