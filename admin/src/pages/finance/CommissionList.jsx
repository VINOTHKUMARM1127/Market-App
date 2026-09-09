import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import { DollarSign, Eye } from 'lucide-react';

export default function CommissionList() {
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => { fetch(); }, [statusFilter]);

  async function fetch() {
    setLoading(true);
    let query = supabase.from('commission_agreements').select('*, store:stores(name, fulfillment_mode, section:sections(name))').order('created_at', { ascending: false });
    if (statusFilter) query = query.eq('status', statusFilter);
    const { data } = await query;
    setStores(data || []);
    setLoading(false);
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <h1 className="text-xl font-bold text-slate-800">Commissions</h1>
      <div className="glass-card p-4">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="select min-w-[140px]">
          <option value="">All</option><option value="active">Active</option><option value="paused">Paused</option><option value="terminated">Terminated</option>
        </select>
      </div>
      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={8} rows={5} /> : stores.length === 0 ? <EmptyState icon={DollarSign} title="No commission agreements" /> : (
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
    </div>
  );
}


