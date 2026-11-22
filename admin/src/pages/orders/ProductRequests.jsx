import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { SectionBadge } from '../../components/shared/StatusBadge';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { Package, CheckCircle2, Eye } from 'lucide-react';
import { format } from 'date-fns';

/**
 * Product Requests queue — Path A items.
 * Generic product requests with no store assigned (store_id IS NULL, status = 'pending').
 * Business rule 4.1: These NEVER auto-assign to a partner store.
 * Fulfilling party is always "Owner Stock".
 */
export default function ProductRequests() {
  const toast = useToast();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adminStoreId, setAdminStoreId] = useState(null);
  const [confirming, setConfirming] = useState(null);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    async function loadAdminStoreId() {
      const { data, error } = await supabase.rpc('get_admin_store_id');
      if (data && !error) setAdminStoreId(data);
      else {
        setLoadError('Owner stock could not be loaded.');
        setLoading(false);
      }
    }
    loadAdminStoreId();
  }, []);

  useEffect(() => {
    if (adminStoreId) fetchRequests();
  }, [adminStoreId]);

  async function fetchRequests() {
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await supabase
        .from('orders')
        .select(`
          *,
          customer:users!orders_customer_id_fkey(name, phone),
          section:sections(name),
          payments(method, status)
        `)
        .eq('store_id', adminStoreId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRequests(data || []);
    } catch (err) {
      setLoadError(err.message || 'Could not load product requests.');
    } finally {
      setLoading(false);
    }
  }

  function needsCapture(order) {
    return order.payment_method === 'razorpay' &&
      !order.payments?.some(payment => payment.method === 'razorpay' && payment.status === 'captured');
  }

  async function confirmFulfillment(order) {
    if (confirming || needsCapture(order)) return;
    setConfirming(order.id);
    try {
      const { error } = await supabase.rpc('admin_update_order_status', {
        p_order_id: order.id,
        p_new_status: 'confirmed',
      });
      if (error) throw error;
      toast.success('Order confirmed successfully.');
    } catch (err) {
      toast.error(err.message || 'Failed to confirm order.');
    } finally {
      await fetchRequests();
      setConfirming(null);
    }
  }

  if (loading) return <SkeletonTable columns={8} rows={5} />;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Product Requests</h1>
        <p className="text-sm text-slate-500 mt-1">
          Generic requests awaiting fulfillment confirmation — always fulfilled from owner stock
        </p>
      </div>

      <div className="glass-card overflow-hidden">
        {loadError ? (
          <p role="alert" className="p-4 text-red-700">{loadError}</p>
        ) : requests.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No pending product requests"
            description="All product requests have been processed."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Customer</th>
                  <th>Section</th>
                  <th>Fulfilling Party</th>
                  <th>Total</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((req) => (
                  <tr key={req.id}>
                    <td>
                      <span className="font-mono text-xs text-brand-400">{req.id.slice(0, 8)}</span>
                    </td>
                    <td>
                      <p className="text-sm text-slate-700">{req.customer?.name}</p>
                      <p className="text-xs text-slate-500">{req.customer?.phone}</p>
                    </td>
                    <td>{req.section?.name && <SectionBadge section={req.section.name} />}</td>
                    <td>
                      {/* Rule 4.1: Always owner stock, never a partner store */}
                      <span className="badge badge-info">Owner Stock</span>
                    </td>
                    <td className="font-medium text-slate-700">
                      ₹{parseFloat(req.total).toLocaleString('en-IN')}
                    </td>
                    <td className="text-xs text-slate-500">
                      {format(new Date(req.created_at), 'dd MMM, HH:mm')}
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => confirmFulfillment(req)}
                          disabled={Boolean(confirming) || needsCapture(req)}
                          className="btn-success btn-sm"
                        >
                          <CheckCircle2 size={14} />
                          {needsCapture(req) ? 'Awaiting payment' : confirming === req.id ? 'Confirming…' : 'Confirm'}
                        </button>
                        <Link to={`/orders/${req.id}`} className="btn-ghost btn-sm">
                          <Eye size={14} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}


