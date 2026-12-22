import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { Skeleton } from '../../components/ui/States';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { format } from 'date-fns';

const CHART_COLORS = ['#5c7cfa', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#3b82f6'];

export default function RevenueReport() {
  const [data, setData] = useState([]);
  const [summary, setSummary] = useState({ total: 0, platformFee: 0, deliveryCharge: 0 });
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(30);

  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    async function load(active) {
      const { data: rows, error } = await supabase.rpc('daily_delivered_revenue', { p_days: days }).order('day');
      if (error || rows?.length !== days) throw error || new Error('Incomplete revenue report');
      if (!active()) return;
      const sum = key => rows.reduce((n, row) => n + Math.round(Number(row[key]) * 100), 0) / 100;
      setData(rows.map(row => ({ ...row, date: format(new Date(row.day + 'T12:00:00'), 'MMM dd') })));
      setSummary({ total: sum('revenue'), platformFee: sum('platform_fee'), deliveryCharge: sum('delivery_charge') });
    }
    let cancelled = false;
    setFailed(false);
    setLoading(true);
    load(() => !cancelled)
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [days, attempt]);

  if (failed) return <div role="alert">Could not load this report. <button className="btn-secondary"
    onClick={() => setAttempt(n => n + 1)}>Retry</button></div>;
  if (loading) return <Skeleton className="h-[350px] w-full" />;

  const customTooltipStyle = { backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '10px 14px' };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">Revenue Report</h1>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="select w-32">
          <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-card p-6">
          <p className="text-xs text-slate-500 mb-1">Delivered merchandise (IST)</p>
          <p className="text-2xl font-bold text-slate-800">₹{summary.total.toLocaleString('en-IN')}</p>
        </div>
        <div className="glass-card p-6">
          <p className="text-xs text-slate-500 mb-1">Total Platform Fees</p>
          <p className="text-2xl font-bold text-success-400">₹{summary.platformFee.toLocaleString('en-IN')}</p>
        </div>
        <div className="glass-card p-6">
          <p className="text-xs text-slate-500 mb-1">Total Delivery Charges</p>
          <p className="text-2xl font-bold text-brand-400">₹{summary.deliveryCharge.toLocaleString('en-IN')}</p>
        </div>
      </div>

      <div className="glass-card p-6">
        <h3 className="text-sm font-semibold text-slate-800 mb-6">Daily Revenue</h3>
        {loading ? <div className="w-full h-[350px]"><Skeleton className="w-full h-full" /></div> : (
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: 'rgba(0,0,0,0.1)' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`} />
              <Tooltip contentStyle={customTooltipStyle} labelStyle={{ color: '#475569' }} formatter={(value) => [`₹${value.toLocaleString('en-IN')}`, 'Revenue']} />
              <Bar dataKey="revenue" radius={[4, 4, 0, 0]} maxBarSize={40}>
                {data.map((_, idx) => <Cell key={idx} fill={CHART_COLORS[0]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}


