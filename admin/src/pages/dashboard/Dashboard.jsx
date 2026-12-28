import { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { useAuth } from '../../contexts/AuthContext';
import supabase from '../../lib/supabase';
import { SkeletonKpiCard, Skeleton } from '../../components/ui/States';
import { StatusBadge } from '../../components/shared/StatusBadge';
import {
  ShoppingCart, DollarSign, Store, Clock,
  Users, Truck, Package, ArrowUpRight
} from 'lucide-react';
import {
  LineChart, Line, BarChart, Bar, Cell,
  ResponsiveContainer, XAxis, YAxis, CartesianGrid, Tooltip
} from 'recharts';
function indiaDay(offset = 0) {
  const date = new Date(Date.now() + 19800000 - offset * 86400000).toISOString().slice(0, 10);
  return [date + 'T00:00:00+05:30', date + 'T23:59:59.999999+05:30'];
}

const CHART_COLORS = ['#5c7cfa', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#3b82f6'];

async function loadDeliveredRevenue() {
  const { data, error } = await supabase.rpc('delivered_sales_summary');
  if (!error) {
    if (!Number.isFinite(data?.total) || !Array.isArray(data.sections)) throw Error('Invalid sales');
    return { ...data, bySection: new Map(data.sections) };
  }
  if (error.code !== 'PGRST202') throw error;
  const pageSize = 500;
  let total = 0;
  const bySection = new Map();
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase.from('orders').select('id, section_id, total')
      .eq('status', 'delivered').order('id').range(from, from + pageSize - 1);
    if (error) throw error;
    for (const order of data) {
      if (order.total == null || !Number.isFinite(+order.total)) throw Error('Invalid sale');
      const amount = Math.round(Number(order.total) * 100);
      total += amount;
      bySection.set(order.section_id, (bySection.get(order.section_id) ?? 0) + amount);
    }
    if (data.length < pageSize) return { total: total / 100, bySection: new Map([...bySection].map(([k, v]) => [k, v / 100])) };
  }
}

export default function Dashboard() {
  const { isSuperAdmin } = useAuth();
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState({
    todayOrders: 0,
    totalRevenue: null,
    pendingApprovals: 0,
    activeStores: 0,
    totalCustomers: 0,
    activeDelivery: 0,
    providerRequests: 0,
    needsDriver: 0,
  });
  const [ordersTrend, setOrdersTrend] = useState([]);
  const [revBySection, setRevBySection] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);

  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!isSuperAdmin) return;
    let active = true;
    async function fetchDashboardData() {
      setFailed(false);
      setLoading(true);
      const [todayStart, todayEnd] = indiaDay();
      const independent = async request => {
        try {
          const result = await request;
          if (result.error) throw result.error;
          return result;
        } catch {
          if (active) setFailed(true);
          return {};
        }
      };
      const [
        ordersToday,
        revenue,
        pendingStores,
        pendingDelivery,
        activeStores,
        customers,
        deliveryPartners,
        providerRequests,
        needsDriver,
      ] = await Promise.all([
        // Today's orders count
        supabase
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', todayStart)
          .lte('created_at', todayEnd),
        // Keep the dashboard's existing delivered-merchandise revenue definition.
        loadDeliveredRevenue(),
        // Pending store approvals
        supabase
          .from('stores')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending')
          .eq('is_admin_store', false),
        // Pending delivery approvals
        supabase
          .from('delivery_partners')
          .select('id', { count: 'exact', head: true })
          .eq('kyc_status', 'pending'),
        // Active stores
        supabase
          .from('stores')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'approved')
          .eq('is_admin_store', false),
        // Total customers
        supabase
          .from('users')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'customer'),
        // Active delivery partners
        supabase
          .from('delivery_partners')
          .select('id', { count: 'exact', head: true })
          .eq('verified', true),
        // Pending provider product requests
        supabase
          .from('product_requests')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending'),
        // Orders ready but needing driver
        supabase
          .from('orders')
          .select('id, delivery_assignments!left(id)', { count: 'exact', head: true })
          .eq('status', 'ready')
          .is('delivery_assignments.id', null),
      ].map(independent));
      if (!active) return;
      setKpis({
        breakdown: revenue.platform == null ? null : revenue,
        todayOrders: ordersToday.count,
        totalRevenue: revenue?.total ?? null,
        pendingApprovals: pendingStores.count == null || pendingDelivery.count == null ? null : pendingStores.count + pendingDelivery.count,
        activeStores: activeStores.count,
        totalCustomers: customers.count,
        activeDelivery: deliveryPartners.count,
        providerRequests: providerRequests.count,
        needsDriver: needsDriver.count,
      });

      setLoading(false);
      const [sections, activity, ...days] = await Promise.all([
        supabase.from('sections').select('id,name'),
        supabase.from('order_status_history').select('*, orders(id,total,status)')
          .order('created_at', { ascending: false }).limit(10),
        ...Array.from({ length: 13 }, (_, i) => {
          const [start, end] = indiaDay(13 - i);
          return supabase.from('orders').select('id', { count: 'exact', head: true })
            .gte('created_at', start).lte('created_at', end);
        }),
      ].map(independent));
      if (!active) return;
      setOrdersTrend([...days, ordersToday].map(({ count }, i) => ({
        date: indiaDay(13 - i)[0].slice(5, 10), orders: count ?? null,
      })));
      setRevBySection(revenue.bySection && sections.data ? sections.data.map(section => ({
        name: section.name, revenue: revenue.bySection.get(section.id) ?? 0,
      })) : []);
      setRecentActivity(activity.data ?? []);
    }
    const timer = setTimeout(fetchDashboardData, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [attempt, isSuperAdmin]);

  if (!isSuperAdmin) return <div className="glass-card p-6"><h1>Telecalling dashboard</h1>
    <a className="btn-primary mt-4" href="/orders/service-requests">Service requests</a>
    <a className="btn-secondary mt-4" href="/orders/workforce-requests">Workforce requests</a></div>;
  if (loading) {
    return (
      <div className="space-y-6 animate-fade-in">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {[1, 2, 3, 4, 5, 6].map(i => <SkeletonKpiCard key={i} />)}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="glass-card p-6 h-[340px] flex flex-col">
            <Skeleton className="h-4 w-40 mb-6" />
            <Skeleton className="flex-1 w-full" />
          </div>
          <div className="glass-card p-6 h-[340px] flex flex-col">
            <Skeleton className="h-4 w-40 mb-6" />
            <Skeleton className="flex-1 w-full" />
          </div>
        </div>
      </div>
    );
  }

  const kpiCards = [
    {
      label: "Today's Orders",
      value: kpis.todayOrders,
      icon: ShoppingCart,
      color: 'text-brand-400',
      bgColor: 'bg-brand-500/10',
      trend: null,
    },
    {
      label: 'Delivered merchandise sales · All time',
      value: kpis.totalRevenue == null ? 'Unavailable' : `₹${kpis.totalRevenue.toLocaleString('en-IN')}`,
      icon: DollarSign,
      color: 'text-success-400',
      bgColor: 'bg-success-500/10',
      trend: null,
    },
    {
      label: 'Pending Approvals',
      value: kpis.pendingApprovals,
      icon: Clock,
      color: 'text-warning-400',
      bgColor: 'bg-warning-500/10',
      trend: null,
    },
    {
      label: 'Provider Requests',
      value: kpis.providerRequests,
      icon: Package,
      color: 'text-brand-400',
      bgColor: 'bg-brand-500/10',
      trend: null,
    },
    {
      label: 'Active Stores',
      value: kpis.activeStores,
      icon: Store,
      color: 'text-clothing',
      bgColor: 'bg-clothing/10',
      trend: null,
    },
    {
      label: 'Customers',
      value: kpis.totalCustomers,
      icon: Users,
      color: 'text-services',
      bgColor: 'bg-services/10',
      trend: null,
    },
    {
      label: 'Active Delivery',
      value: kpis.activeDelivery,
      icon: Truck,
      color: 'text-meat',
      bgColor: 'bg-meat/10',
      trend: null,
    },
    {
      label: 'Needs Driver',
      value: kpis.needsDriver,
      icon: Package,
      color: 'text-danger-400',
      bgColor: 'bg-danger-500/10',
      trend: null,
    },
  ];

  const customTooltipStyle = {
    backgroundColor: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    padding: '10px 14px',
    boxShadow: '0 8px 32px rgba(0,0,0,0.08)',
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {failed && <div role="alert">Some dashboard data is unavailable. <button className="btn-secondary" onClick={() => retry(n => n + 1)}>Retry</button></div>}
      {kpis.breakdown && <div className="glass-card p-4 flex gap-5 flex-wrap text-sm">
        <span>Platform fees ₹{kpis.breakdown.platform}</span><span>Delivery charges ₹{kpis.breakdown.delivery}</span>
        <span>Partner earnings ₹{kpis.breakdown.earnings}</span>
        <span>Commissions to stores ₹{kpis.breakdown.store_commission}</span>
        <span>Commissions to platform ₹{kpis.breakdown.platform_commission}</span>
        <span>Refunded payments ₹{kpis.breakdown.refunds}</span>
        <span>Pending settlements {kpis.breakdown.settlements_pending}</span>
      </div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpiCards.map((card, i) => (
          <div key={i} className="kpi-card" style={{ animationDelay: `${i * 50}ms` }}>
            <div className="flex items-start justify-between mb-4">
              <div className={`w-10 h-10 rounded-xl ${card.bgColor} flex items-center justify-center`}>
                <card.icon size={20} className={card.color} />
              </div>
              {card.trend && (
                <span className="inline-flex items-center text-xs text-success-400 font-medium">
                  <ArrowUpRight size={12} />
                  {card.trend}
                </span>
              )}
            </div>
            <p className="text-2xl font-bold text-slate-800 tracking-tight">{card.value ?? 'Unavailable'}</p>
            <p className="text-xs text-slate-500 mt-1">{card.label}</p>
            {/* Decorative gradient */}
            <div className={`absolute -bottom-10 -right-10 w-32 h-32 ${card.bgColor} rounded-full blur-2xl opacity-30`} />
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Orders Trend */}
        <div className="glass-card p-6">
          <h3 className="text-sm font-semibold text-slate-800 mb-4">Orders Trend (14 days)</h3>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={ordersTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: 'rgba(0,0,0,0.1)' }}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip contentStyle={customTooltipStyle} labelStyle={{ color: '#475569' }} />
              <Line
                type="monotone"
                dataKey="orders"
                stroke="#5c7cfa"
                strokeWidth={2.5}
                dot={{ r: 3, fill: '#5c7cfa', strokeWidth: 0 }}
                activeDot={{ r: 5, fill: '#5c7cfa', strokeWidth: 2, stroke: '#fff' }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Delivered merchandise by section */}
        <div className="glass-card p-6">
          <h3 className="text-sm font-semibold text-slate-800 mb-4">Revenue by Section</h3>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={revBySection}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: 'rgba(0,0,0,0.1)' }}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
              />
              <Tooltip
                contentStyle={customTooltipStyle}
                labelStyle={{ color: '#475569' }}
                formatter={(value) => [`₹${value.toLocaleString('en-IN')}`, 'Revenue']}
              />
              <Bar dataKey="revenue" radius={[6, 6, 0, 0]} maxBarSize={50}>
                {revBySection.map((_, idx) => (
                  <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Recent Activity */}
      {isSuperAdmin && (
        <div className="glass-card p-6">
          <h3 className="text-sm font-semibold text-slate-800 mb-4">Recent Activity</h3>
          <div className="space-y-3">
            {recentActivity.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">No recent activity</p>
            ) : (
              recentActivity.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-4 p-3 rounded-xl hover:bg-slate-50 transition-colors"
                >
                  <div className="w-2 h-2 rounded-full bg-brand-400 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-slate-700">
                      Order <span className="font-mono text-brand-400">
                        {item.order_id?.slice(0, 8)}
                      </span>
                      {' '}→ <StatusBadge status={item.status} />
                    </p>
                    {item.notes && (
                      <p className="text-xs text-slate-500 truncate">{item.notes}</p>
                    )}
                  </div>
                  <span className="text-xs text-slate-500 shrink-0">
                    {format(new Date(item.created_at), 'HH:mm')}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

