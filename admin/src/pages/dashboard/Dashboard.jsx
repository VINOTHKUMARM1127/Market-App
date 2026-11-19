import { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import supabase from '../../lib/supabase';
import { SkeletonKpiCard, Skeleton } from '../../components/ui/States';
import { StatusBadge } from '../../components/shared/StatusBadge';
import {
  ShoppingCart, DollarSign, Store, Clock,
  TrendingUp, Users, Truck, Package, ArrowUpRight
} from 'lucide-react';
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  ResponsiveContainer, XAxis, YAxis, CartesianGrid, Tooltip, Legend
} from 'recharts';
import { format, subDays, startOfDay, endOfDay } from 'date-fns';

const CHART_COLORS = ['#5c7cfa', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#3b82f6'];

export default function Dashboard() {
  const { isSuperAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState({
    todayOrders: 0,
    totalRevenue: 0,
    pendingApprovals: 0,
    activeStores: 0,
    totalCustomers: 0,
    activeDelivery: 0,
    providerRequests: 0,
    needsDriver: 0,
  });
  const [ordersTrend, setOrdersTrend] = useState([]);
  const [revBySection, setRevBySection] = useState([]);
  const [revByGroup, setRevByGroup] = useState([]);
  const [revMode, setRevMode] = useState('section'); // 'section' | 'group'
  const [recentActivity, setRecentActivity] = useState([]);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  async function fetchDashboardData() {
    setLoading(true);
    try {
      const today = new Date();
      const todayStart = startOfDay(today).toISOString();
      const todayEnd = endOfDay(today).toISOString();

      // KPI queries in parallel
      const [
        ordersToday,
        revenue,
        pendingStores,
        pendingDelivery,
        activeStores,
        customers,
        deliveryPartners,
      ] = await Promise.all([
        // Today's orders count
        supabase
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', todayStart)
          .lte('created_at', todayEnd),
        // Total revenue (sum of all delivered orders)
        supabase
          .from('orders')
          .select('total')
          .eq('status', 'delivered'),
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
      ]);

      const totalRev = revenue.data?.reduce((sum, o) => sum + (parseFloat(o.total) || 0), 0) || 0;

      setKpis({
        todayOrders: ordersToday.count || 0,
        totalRevenue: totalRev,
        pendingApprovals: (pendingStores.count || 0) + (pendingDelivery.count || 0),
        activeStores: activeStores.count || 0,
        totalCustomers: customers.count || 0,
        activeDelivery: deliveryPartners.count || 0,
        providerRequests: (arguments[0]?.[7]?.count) || 0, // 8th item in Promise.all array
        needsDriver: (arguments[0]?.[8]?.count) || 0, // 9th item in Promise.all array
      });

      // Orders trend (last 14 days)
      const trendData = [];
      for (let i = 13; i >= 0; i--) {
        const day = subDays(today, i);
        const dayStart = startOfDay(day).toISOString();
        const dayEnd = endOfDay(day).toISOString();

        const { count } = await supabase
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', dayStart)
          .lte('created_at', dayEnd);

        trendData.push({
          date: format(day, 'MMM dd'),
          orders: count || 0,
        });
      }
      setOrdersTrend(trendData);

      // Revenue by Section and by Group in ONE aggregated query (no N+1 loop)
      const [{ data: deliveredItems }, { data: allSections }, { data: allGroups }] = await Promise.all([
        supabase
          .from('order_items')
          .select('total_price, section_id, order:orders!inner(status)')
          .eq('order.status', 'delivered'),
        supabase.from('sections').select('id, name, theme_color, group_id').order('sort_order'),
        supabase.from('section_groups').select('id, name').order('sort_order'),
      ]);

      const sectionTotals = {};
      (deliveredItems || []).forEach((item) => {
        if (item.section_id) {
          sectionTotals[item.section_id] = (sectionTotals[item.section_id] || 0) + (parseFloat(item.total_price) || 0);
        }
      });

      const sectionRevenue = (allSections || []).map((s) => ({
        id: s.id,
        name: s.name,
        revenue: sectionTotals[s.id] || 0,
        color: s.theme_color,
      }));
      setRevBySection(sectionRevenue);

      const groupTotals = {};
      (allSections || []).forEach((s) => {
        if (s.group_id) {
          groupTotals[s.group_id] = (groupTotals[s.group_id] || 0) + (sectionTotals[s.id] || 0);
        }
      });

      const groupRevenue = (allGroups || []).map((g) => ({
        id: g.id,
        name: g.name,
        revenue: groupTotals[g.id] || 0,
      }));
      setRevByGroup(groupRevenue);

      // Recent activity
      const { data: activity } = await supabase
        .from('order_status_history')
        .select('*, orders(id, total, status)')
        .order('created_at', { ascending: false })
        .limit(10);

      setRecentActivity(activity || []);
    } catch (err) {
      console.error('Dashboard data fetch error:', err);
    } finally {
      setLoading(false);
    }
  }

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
      trend: '+12%',
    },
    {
      label: 'Total Revenue',
      value: `₹${kpis.totalRevenue.toLocaleString('en-IN')}`,
      icon: DollarSign,
      color: 'text-success-400',
      bgColor: 'bg-success-500/10',
      trend: '+8%',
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
      trend: '+3',
    },
    {
      label: 'Customers',
      value: kpis.totalCustomers,
      icon: Users,
      color: 'text-services',
      bgColor: 'bg-services/10',
      trend: '+5%',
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
      {/* KPI Cards */}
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
            <p className="text-2xl font-bold text-slate-800 tracking-tight">{card.value}</p>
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

        {/* Revenue by Section / Group */}
        <div className="glass-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-800">
              Revenue {revMode === 'section' ? 'by Section' : 'by Group'}
            </h3>
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setRevMode('section')}
                className={`text-xs px-2.5 py-1 rounded-md font-medium transition-colors ${
                  revMode === 'section' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Sections
              </button>
              <button
                type="button"
                onClick={() => setRevMode('group')}
                className={`text-xs px-2.5 py-1 rounded-md font-medium transition-colors ${
                  revMode === 'group' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Groups
              </button>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={revMode === 'section' ? revBySection : revByGroup}>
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
                {(revMode === 'section' ? revBySection : revByGroup).map((item, idx) => (
                  <Cell
                    key={idx}
                    fill={item.color || CHART_COLORS[idx % CHART_COLORS.length]}
                  />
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
              recentActivity.map((item, i) => (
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

