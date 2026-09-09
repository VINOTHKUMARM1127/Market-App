import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { StatusBadge, SectionBadge } from '../../components/shared/StatusBadge';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { Package, CheckCircle2, XCircle, Loader2, Image as ImageIcon } from 'lucide-react';
import { format } from 'date-fns';

export default function ProviderProductRequests() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('pending'); // 'pending' | 'approved' | 'rejected'
  
  const [rejectModal, setRejectModal] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [processing, setProcessing] = useState(false);

  useEffect(() => { fetchRequests(); }, [filter]);

  async function fetchRequests() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('product_requests')
        .select(`
          *,
          store:stores(name, owner_name),
          section:sections(name),
          category:categories(name)
        `)
        .eq('status', filter)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRequests(data || []);
    } catch (err) {
      console.error('Failed to fetch provider product requests:', err);
    } finally {
      setLoading(false);
    }
  }

  async function approveRequest(reqId) {
    if (!confirm('Approve this product and add it to the master catalog?')) return;
    setProcessing(true);
    try {
      const { error } = await supabase.rpc('admin_review_product_request', {
        p_request_id: reqId,
        p_approve: true
      });
      if (error) throw error;
      fetchRequests();
    } catch (err) {
      console.error('Failed to approve request:', err);
      alert('Error: ' + err.message);
    } finally {
      setProcessing(false);
    }
  }

  async function rejectRequest() {
    if (!selectedRequest || !rejectReason.trim()) return;
    setProcessing(true);
    try {
      const { error } = await supabase.rpc('admin_review_product_request', {
        p_request_id: selectedRequest.id,
        p_approve: false,
        p_rejection_reason: rejectReason
      });
      if (error) throw error;
      setRejectModal(false);
      setRejectReason('');
      fetchRequests();
    } catch (err) {
      console.error('Failed to reject request:', err);
      alert('Error: ' + err.message);
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Provider Product Requests</h1>
          <p className="text-sm text-slate-500 mt-1">Review new catalog items submitted by store owners</p>
        </div>
        
        <div className="flex bg-surface rounded-lg p-1 border border-white/10">
          <button 
            onClick={() => setFilter('pending')} 
            className={`px-4 py-2 rounded-md text-sm transition-colors ${filter === 'pending' ? 'bg-slate-100 text-slate-800 font-medium' : 'text-slate-500 hover:text-slate-800'}`}
          >
            Pending
          </button>
          <button 
            onClick={() => setFilter('approved')} 
            className={`px-4 py-2 rounded-md text-sm transition-colors ${filter === 'approved' ? 'bg-slate-100 text-slate-800 font-medium' : 'text-slate-500 hover:text-slate-800'}`}
          >
            Approved
          </button>
          <button 
            onClick={() => setFilter('rejected')} 
            className={`px-4 py-2 rounded-md text-sm transition-colors ${filter === 'rejected' ? 'bg-slate-100 text-slate-800 font-medium' : 'text-slate-500 hover:text-slate-800'}`}
          >
            Rejected
          </button>
        </div>
      </div>

      <div className="glass-card overflow-hidden">
        {loading ? (
          <SkeletonTable columns={6} rows={5} />
        ) : requests.length === 0 ? (
          <EmptyState
            icon={Package}
            title={`No ${filter} requests`}
            description="There are no product requests matching this status."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product Details</th>
                  <th>Store</th>
                  <th>Category</th>
                  <th>Proposed Price</th>
                  <th>Date</th>
                  {filter === 'pending' && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {requests.map((req) => (
                  <tr key={req.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-surface flex items-center justify-center shrink-0 border border-slate-200 overflow-hidden">
                          {req.images && req.images.length > 0 ? (
                            <img src={req.images[0]} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <ImageIcon size={18} className="text-slate-400" />
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-slate-700">{req.name}</p>
                          {req.unit && <p className="text-xs text-slate-500">{req.unit}</p>}
                        </div>
                      </div>
                    </td>
                    <td>
                      <p className="text-sm text-slate-700">{req.store?.name}</p>
                      <p className="text-xs text-slate-500">{req.store?.owner_name}</p>
                    </td>
                    <td>
                      <div className="flex flex-col gap-1 items-start">
                        {req.section?.name && <SectionBadge section={req.section.name} />}
                        <span className="text-xs text-slate-500">{req.category?.name}</span>
                      </div>
                    </td>
                    <td className="font-medium text-slate-700">
                      {req.proposed_price ? `₹${parseFloat(req.proposed_price).toLocaleString('en-IN')}` : '—'}
                    </td>
                    <td className="text-xs text-slate-500">
                      {format(new Date(req.created_at), 'dd MMM, HH:mm')}
                    </td>
                    {filter === 'pending' && (
                      <td>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => approveRequest(req.id)}
                            disabled={processing}
                            className="btn-success btn-sm"
                          >
                            <CheckCircle2 size={14} /> Approve
                          </button>
                          <button
                            onClick={() => { setSelectedRequest(req); setRejectModal(true); }}
                            className="btn-danger btn-sm"
                          >
                            <XCircle size={14} /> Reject
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal isOpen={rejectModal} onClose={() => setRejectModal(false)} title="Reject Product Request">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Rejecting request for: <span className="font-medium text-slate-800">{selectedRequest?.name}</span></p>
          <div>
            <label className="input-label">Reason (required)</label>
            <textarea
              className="input min-h-[100px]"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Provide a reason for rejection (this will be sent to the store owner)..."
              required
            />
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setRejectModal(false)} className="btn-secondary">Cancel</button>
            <button onClick={rejectRequest} disabled={!rejectReason.trim() || processing} className="btn-danger">
              {processing ? <Loader2 size={14} className="animate-spin" /> : 'Reject'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
