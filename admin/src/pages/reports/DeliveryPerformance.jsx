import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { Skeleton, EmptyState } from '../../components/ui/States';
import { Truck } from 'lucide-react';
import { StatusBadge } from '../../components/shared/StatusBadge';

export default function DeliveryPerformance() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { fetch(); }, []);

  async function fetch() {
    setLoading(true);
    const [partnersRes, assignmentsRes] = await Promise.all([
      supabase.from('delivery_partners').select('id, name, kyc_status, verified'),
      supabase.from('delivery_assignments').select('partner_id, status')
    ]);

    const partners = partnersRes.data || [];
    const assignments = assignmentsRes.data || [];

    const stats = partners.map((p) => {
      const pAssign = assignments.filter((a) => a.partner_id === p.id);
      const completed = pAssign.filter((a) => a.status === 'delivered').length;
      const total = pAssign.length;
      return { ...p, completedOrders: completed, totalAssigned: total };
    }).sort((a, b) => b.completedOrders - a.completedOrders);

    setData(stats);
    setLoading(false);
  }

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


