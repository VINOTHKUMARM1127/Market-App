import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import { DollarSign, CheckCircle2, Loader2 } from 'lucide-react';
import { format } from 'date-fns';

/**
 * Settlements — monthly payout batches, nets on payable_to direction.
 * Mark-as-paid is a manual status flip only (no real bank transfer).
 */
export default function Settlements() {
  const { profile } = useAuth();
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => { fetch(); }, [statusFilter]);

  async function fetch() {
    setLoading(true);
    let query = supabase.from('settlements').select('*, store:stores(name)').order('created_at', { ascending: false });
    if (statusFilter) query = query.eq('status', statusFilter);
    const { data } = await query;
    setSettlements(data || []);
    setLoading(false);
  }

  async function markAsPaid(id) {
    await supabase.from('settlements').update({ status: 'paid', paid_at: new Date().toISOString(), paid_by: profile.id }).eq('id', id);
    // TODO: Send settlement notice email via Resend Edge Function
    fetch();
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <h1 className="text-xl font-bold text-slate-800">Settlements</h1>
      <div className="glass-card p-4">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="select min-w-[140px]">
          <option value="">All</option><option value="pending">Pending</option><option value="paid">Paid</option>
        </select>
      </div>
      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={9} rows={5} /> : settlements.length === 0 ? <EmptyState icon={DollarSign} title="No settlements" /> : (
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
                      <button onClick={() => markAsPaid(s.id)} className="btn-success btn-sm"><CheckCircle2 size={14} /> Mark Paid</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}


