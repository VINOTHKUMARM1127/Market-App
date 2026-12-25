import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { StatusBadge } from '../../components/shared/StatusBadge';
import Pagination from '../../components/ui/Pagination';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import { CreditCard } from 'lucide-react';
import { format } from 'date-fns';

/** Payments — display-only. Records created by customer app / gateway webhooks. */
export default function Payments() {
  const [failed, setFailed] = useState(false);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [methodFilter, setMethodFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [refundingId, setRefundingId] = useState(null);
  const pageSize = 20;

  useEffect(() => { fetch(); }, [page, methodFilter, statusFilter]);

  async function fetch() {
    setLoading(true);
    let query = supabase.from('payments').select('*, order:orders(id)', { count: 'exact' }).order('created_at', { ascending: false });
    if (methodFilter) query = query.eq('method', methodFilter);
    if (statusFilter) query = query.eq('status', statusFilter);
    const from = (page - 1) * pageSize;
    query = query.range(from, from + pageSize - 1);
    const { data, count, error } = await query;
    setFailed(Boolean(error));
    if (error) { setLoading(false); return; }
    setPayments(data || []);
    setTotal(count || 0);
    setLoading(false);
  }

  async function handleRefund(payment) {
    if (!window.confirm('Are you sure you want to refund this payment via Razorpay?')) return;
    setRefundingId(payment.id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/process-refund`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ order_id: payment.order_id, reason: 'Admin requested refund' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to refund');
      fetch();
    } catch (err) {
      alert(err.message);
    } finally {
      setRefundingId(null);
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div><h1 className="text-xl font-bold text-slate-800">Payments</h1><p className="text-sm text-slate-500 mt-1">Display-only — records created by customer app</p></div>
      <div className="glass-card p-4 flex gap-3">
        <select value={methodFilter} onChange={(e) => { setMethodFilter(e.target.value); setPage(1); }} className="select min-w-[130px]">
          <option value="">All Methods</option><option value="razorpay">Razorpay</option><option value="cod">COD</option>
        </select>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="select min-w-[130px]">
          <option value="">All Statuses</option><option value="pending">Pending</option><option value="captured">Captured / Collected</option><option value="failed">Failed</option><option value="refunded">Refunded</option>
        </select>
      </div>
      {failed && <p role="alert">Payments could not be loaded. <button onClick={fetch}>Retry</button></p>}
      <div hidden={failed} className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={7} rows={5} /> : payments.length === 0 ? <EmptyState icon={CreditCard} title="No payments" /> : (
          <>
            <table className="data-table">
              <thead><tr><th>Order</th><th>Method</th><th>Gateway Ref</th><th>Amount</th><th>Status</th><th>Date</th><th>Action</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono text-xs text-brand-400">{p.order_id?.slice(0, 8)}</td>
                    <td className="text-sm text-slate-700 uppercase">{p.method}</td>
                    <td className="text-xs text-slate-500 font-mono">{p.gateway_ref || '—'}</td>
                    <td className="text-sm font-medium text-slate-700">₹{parseFloat(p.amount).toLocaleString('en-IN')}</td>
                    <td>
                      {p.method === 'cod' && p.status === 'captured' ? (
                        <StatusBadge status="collected" />
                      ) : (
                        <StatusBadge status={p.status} />
                      )}
                    </td>
                    <td className="text-xs text-slate-500">{format(new Date(p.created_at), 'dd MMM yyyy')}</td>
                    <td>
                      {p.method === 'razorpay' && p.status === 'captured' && (
                        <button
                          onClick={() => handleRefund(p)}
                          disabled={refundingId === p.id}
                          className="btn-danger text-xs px-2 py-1"
                        >
                          {refundingId === p.id ? 'Refunding...' : 'Refund'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-4 py-3"><Pagination currentPage={page} totalPages={Math.ceil(total / pageSize)} onPageChange={setPage} /></div>
          </>
        )}
      </div>
    </div>
  );
}


