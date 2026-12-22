import { readPages } from '../../lib/pages';
import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { Skeleton, EmptyState } from '../../components/ui/States';
import { Store } from 'lucide-react';
import { StatusBadge, SectionBadge } from '../../components/shared/StatusBadge';

export default function StorePerformance() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);

  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    async function load(active) {
      const [stores, orders] = await Promise.all([
        readPages(() => supabase.from('stores').select('id,name,status,fulfillment_mode,section:sections(name)', { count: 'exact' })
          .eq('status', 'approved').eq('is_admin_store', false).order('id')),
        readPages(() => supabase.from('orders').select('store_id,total', { count: 'exact' })
          .eq('status', 'delivered').order('id')),
      ]);
      const stats = new Map(stores.map(s => [s.id, { ...s, orderCount: 0, totalRevenue: 0 }]));
      for (const order of orders) {
        const store = stats.get(order.store_id);
        if (store) {
          store.orderCount++;
          store.totalRevenue += Math.round(Number(order.total) * 100);
        }
      }
      if (active()) setData([...stats.values()].map(s => ({ ...s, totalRevenue: s.totalRevenue / 100 }))
        .sort((a,b) => b.totalRevenue - a.totalRevenue));
    }
    let cancelled = false;
    setFailed(false);
    setLoading(true);
    load(() => !cancelled)
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [attempt]);

  if (failed) return <div role="alert">Could not load this report. <button className="btn-secondary"
    onClick={() => setAttempt(n => n + 1)}>Retry</button></div>;
  if (loading) return <Skeleton className="h-[350px] w-full" />;

  return (
    <div className="space-y-6 animate-fade-in">
      <h1 className="text-xl font-bold text-slate-800">Store Performance</h1>
      <div className="glass-card overflow-hidden">
        {loading ? <div className="w-full h-[350px]"><Skeleton className="w-full h-full" /></div> : data.length === 0 ? <EmptyState icon={Store} title="No data available" /> : (
          <table className="data-table">
            <thead><tr><th>Store</th><th>Section</th><th>Fulfillment Mode</th><th>Delivered Orders</th><th>Total Revenue</th></tr></thead>
            <tbody>
              {data.map((s) => (
                <tr key={s.id}>
                  <td className="text-sm font-medium text-slate-800">{s.name}</td>
                  <td>{s.section?.name && <SectionBadge section={s.section.name} />}</td>
                  <td><StatusBadge status={s.fulfillment_mode} /></td>
                  <td className="text-sm text-slate-600">{s.orderCount}</td>
                  <td className="text-sm font-bold text-success-400">₹{s.totalRevenue.toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}


