import { readPages } from '../../lib/pages';
import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { Skeleton, EmptyState } from '../../components/ui/States';
import { Truck } from 'lucide-react';
import { StatusBadge } from '../../components/shared/StatusBadge';

export default function DeliveryPerformance() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);

  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    async function load(active) {
      const partners = await readPages(() => supabase.rpc('delivery_performance', {}, { count: 'exact' })
        .order('completed', { ascending: false }).order('id'));
      if (active()) setData(partners.map(p => ({ ...p, completedOrders: p.completed, totalAssigned: p.assigned })));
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
      <h1 className="text-xl font-bold text-slate-800">Delivery Performance</h1>
      <div className="glass-card overflow-hidden">
        {loading ? <div className="w-full h-[350px]"><Skeleton className="w-full h-full" /></div> : data.length === 0 ? <EmptyState icon={Truck} title="No data available" /> : (
          <table className="data-table">
            <thead><tr><th>Partner</th><th>Verified</th><th>KYC Status</th><th>Total Assigned</th><th>Completed Deliveries</th></tr></thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.id}>
                  <td className="text-sm font-medium text-slate-800">{p.name}</td>
                  <td>{p.verified ? <span className="badge badge-success">Yes</span> : <span className="badge badge-neutral">No</span>}</td>
                  <td><StatusBadge status={p.kyc_status} /></td>
                  <td className="text-sm text-slate-600">{p.totalAssigned}</td>
                  <td className="text-sm font-bold text-brand-400">{p.completedOrders}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}


