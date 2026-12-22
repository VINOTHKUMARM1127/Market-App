import { readPages } from '../../lib/pages';
import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { Skeleton } from '../../components/ui/States';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { format, subDays, startOfDay } from 'date-fns';

export default function CustomerGrowth() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({ total: 0, newLast30: 0 });

  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    async function load(active) {
      const today = new Date();
      const startDate = startOfDay(subDays(today, 29)).toISOString();

      const [allRes, recent] = await Promise.all([
        supabase.from('users').select('id', { count: 'exact', head: true }).eq('role', 'customer'),
        readPages(() => supabase.from('users').select('created_at', { count: 'exact' }).eq('role', 'customer').gte('created_at', startDate).order('id'))
      ]);

      if (allRes.error) throw allRes.error;
      if (!active()) return;
      const total = allRes.count;

      const dailyData = {};
      for (let i = 29; i >= 0; i--) {
        const d = format(subDays(today, i), 'MMM dd');
        dailyData[d] = { date: d, newCustomers: 0 };
      }

      recent.forEach((u) => {
        const d = format(new Date(u.created_at), 'MMM dd');
        if (dailyData[d]) dailyData[d].newCustomers += 1;
      });

      setData(Object.values(dailyData));
      setSummary({ total, newLast30: recent.length });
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

  const customTooltipStyle = { backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '10px 14px' };

  return (
    <div className="space-y-6 animate-fade-in">
      <h1 className="text-xl font-bold text-slate-800">Customer Growth</h1>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="glass-card p-6">
          <p className="text-xs text-slate-500 mb-1">Total Customers</p>
          <p className="text-2xl font-bold text-slate-800">{summary.total.toLocaleString()}</p>
        </div>
        <div className="glass-card p-6">
          <p className="text-xs text-slate-500 mb-1">New Customers (Last 30 Days)</p>
          <p className="text-2xl font-bold text-brand-400">+{summary.newLast30.toLocaleString()}</p>
        </div>
      </div>

      <div className="glass-card p-6">
        <h3 className="text-sm font-semibold text-slate-800 mb-6">New Customers Trend (30 Days)</h3>
        {loading ? <div className="w-full h-[350px]"><Skeleton className="w-full h-full" /></div> : (
          <ResponsiveContainer width="100%" height={350}>
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: 'rgba(0,0,0,0.1)' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={customTooltipStyle} labelStyle={{ color: '#475569' }} />
              <Line type="monotone" dataKey="newCustomers" name="New Customers" stroke="#8b5cf6" strokeWidth={3} dot={{ r: 4, fill: '#8b5cf6', strokeWidth: 0 }} activeDot={{ r: 6, fill: '#8b5cf6', strokeWidth: 2, stroke: '#fff' }} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}


