import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { StatusBadge } from '../../components/shared/StatusBadge';
import Pagination from '../../components/ui/Pagination';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import { Users, Eye } from 'lucide-react';
import { format } from 'date-fns';

export default function CustomerList() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [vFilter, setVFilter] = useState('');
  const pageSize = 20;

  useEffect(() => { fetch(); }, [page, vFilter]);

  async function fetch() {
    setLoading(true);
    let query = supabase.from('users').select('*', { count: 'exact' }).eq('role', 'customer').order('created_at', { ascending: false });
    if (vFilter) query = query.eq('verification_status', vFilter);
    const from = (page - 1) * pageSize;
    query = query.range(from, from + pageSize - 1);
    const { data, count } = await query;
    setCustomers(data || []);
    setTotal(count || 0);
    setLoading(false);
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <h1 className="text-xl font-bold text-slate-800">Customers</h1>
      <div className="glass-card p-4">
        <select value={vFilter} onChange={(e) => { setVFilter(e.target.value); setPage(1); }} className="select min-w-[160px]">
          <option value="">All Verification</option><option value="verified">Verified</option><option value="non_verified">Non-verified</option>
        </select>
      </div>
      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={7} rows={5} /> : customers.length === 0 ? <EmptyState icon={Users} title="No customers" /> : (
          <>
            <table className="data-table">
              <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Status</th><th>Joined</th><th></th></tr></thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="text-sm text-slate-700">{c.name || '—'}</td>
                    <td className="text-sm text-slate-600">{c.phone || '—'}</td>
                    <td className="text-sm text-slate-500">{c.email || '—'}</td>
                    <td><StatusBadge status={c.verification_status} /></td>
                    <td className="text-xs text-slate-500">{format(new Date(c.created_at), 'dd MMM yyyy')}</td>
                    <td><Link to={`/customers/${c.id}`} className="btn-ghost btn-sm"><Eye size={14} /></Link></td>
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


