import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import { Phone } from 'lucide-react';
import { format } from 'date-fns';

export default function CallLogs() {
  const { isTelecalling, profile } = useAuth();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [outcomeFilter, setOutcomeFilter] = useState('');

  useEffect(() => { fetch(); }, [outcomeFilter]);

  async function fetch() {
    setLoading(true);
    // RLS scopes this for telecalling users to their own logs
    let query = supabase.from('call_logs').select('*, agent:users!call_logs_agent_id_fkey(name)').order('created_at', { ascending: false });
    if (outcomeFilter) query = query.eq('outcome', outcomeFilter);
    const { data } = await query;
    setLogs(data || []);
    setLoading(false);
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <h1 className="text-xl font-bold text-slate-800">Call Logs</h1>
      <div className="glass-card p-4">
        <select value={outcomeFilter} onChange={(e) => setOutcomeFilter(e.target.value)} className="select min-w-[150px]">
          <option value="">All Outcomes</option>
          <option value="no_answer">No Answer</option><option value="interested">Interested</option>
          <option value="not_interested">Not Interested</option><option value="follow_up">Follow Up</option><option value="converted">Converted</option>
        </select>
      </div>
      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={7} rows={5} /> : logs.length === 0 ? <EmptyState icon={Phone} title="No call logs" /> : (
          <table className="data-table">
            <thead><tr><th>Lead ID</th><th>Type</th><th>Agent</th><th>Outcome</th><th>Notes</th><th>Date</th></tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="font-mono text-xs text-brand-400">{l.lead_id?.slice(0, 8)}</td>
                  <td className="text-sm text-slate-600 capitalize">{l.lead_type?.replace('_', ' ')}</td>
                  <td className="text-sm text-slate-700">{l.agent?.name}</td>
                  <td><span className={`badge ${l.outcome === 'converted' ? 'badge-success' : l.outcome === 'interested' ? 'badge-info' : l.outcome === 'not_interested' ? 'badge-danger' : 'badge-neutral'}`}>{l.outcome?.replace('_', ' ')}</span></td>
                  <td className="text-sm text-slate-500 max-w-[200px] truncate">{l.notes || '—'}</td>
                  <td className="text-xs text-slate-500">{format(new Date(l.created_at), 'dd MMM HH:mm')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}


