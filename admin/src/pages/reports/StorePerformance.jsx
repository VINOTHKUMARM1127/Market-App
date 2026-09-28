import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { Skeleton, EmptyState } from '../../components/ui/States';
import { Store } from 'lucide-react';
import { StatusBadge, SectionBadge } from '../../components/shared/StatusBadge';

export default function StorePerformance() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { fetch(); }, []);

  async function fetch() {
    setLoading(true);
    // Aggregate store performance (simplified version, ideally done via a DB view or Edge Function)
    const [storesRes, ordersRes] = await Promise.all([
      supabase.from('stores').select('id, name, status, fulfillment_mode, section:sections(name)').eq('status', 'approved').eq('is_admin_store', false),
      supabase.from('orders').select('store_id, total').eq('status', 'delivered').not('store_id', 'is', null)
    ]);

    const stores = storesRes.data || [];
    const orders = ordersRes.data || [];

    const stats = stores.map((s) => {
      const storeOrders = orders.filter((o) => o.store_id === s.id);
      const totalRev = storeOrders.reduce((sum, o) => sum + parseFloat(o.total || 0), 0);
      return { ...s, orderCount: storeOrders.length, totalRevenue: totalRev };
    }).sort((a, b) => b.totalRevenue - a.totalRevenue); // Sort by highest revenue

    setData(stats);
    setLoading(false);
  }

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


