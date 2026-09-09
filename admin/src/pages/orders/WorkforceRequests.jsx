import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { Users, Phone, MapPin, Calendar, MessageSquare } from 'lucide-react';
import { format } from 'date-fns';

/**
 * Workforce Requests queue — telecalling-scoped via RLS (rule 4.7).
 */
export default function WorkforceRequests() {
  const { isTelecalling, profile } = useAuth();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [selectedReq, setSelectedReq] = useState(null);
  const [logNotes, setLogNotes] = useState('');
  const [logOutcome, setLogOutcome] = useState('no_answer');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => { fetchRequests(); }, [statusFilter]);

  async function fetchRequests() {
    setLoading(true);
    try {
      let query = supabase
        .from('workforce_requests')
        .select(`
          *,
          category:categories(name),
          agent:users!workforce_requests_assigned_agent_id_fkey(name)
        `)
        .order('created_at', { ascending: false });

      if (statusFilter) query = query.eq('status', statusFilter);

      const { data, error } = await query;
      if (error) throw error;
      setRequests(data || []);
    } catch (err) {
      console.error('Failed to fetch workforce requests:', err);
    } finally {
      setLoading(false);
    }
  }

  async function updateStatus(reqId, newStatus) {
    try {
      const updates = { status: newStatus };
      if (isTelecalling) updates.assigned_agent_id = profile.id;
      const { error } = await supabase.from('workforce_requests').update(updates).eq('id', reqId);
      if (error) throw error;
      fetchRequests();
    } catch (err) {
      console.error('Failed to update:', err);
    }
  }

  async function logCall() {
    if (!selectedReq) return;
    try {
      const { error } = await supabase.from('call_logs').insert({
        lead_id: selectedReq.id,
        lead_type: 'workforce_request',
        agent_id: profile.id,
        outcome: logOutcome,
        notes: logNotes,
      });
      if (error) throw error;
      setLogModalOpen(false);
      setLogNotes('');
    } catch (err) {
      console.error('Failed to log call:', err);
    }
  }

  if (loading) return <SkeletonTable columns={9} rows={5} />;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Workforce Requests</h1>
        <p className="text-sm text-slate-500 mt-1">
          {isTelecalling ? 'Requests in your assigned categories' : 'All workforce requests'}
        </p>
      </div>

      <div className="glass-card p-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="select min-w-[150px]"
        >
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="contacted">Contacted</option>
          <option value="confirmed">Confirmed</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <div className="glass-card overflow-hidden">
        {requests.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No workforce requests"
            description="No workforce requests to process."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Contact</th>
                  <th>Headcount</th>
                  <th>Date Needed</th>
                  <th>Location</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Assigned To</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((req) => (
                  <tr key={req.id}>
                    <td>
                      <p className="text-sm text-slate-700">{req.customer_name || '—'}</p>
                      <p className="text-xs text-slate-500">{req.phone}</p>
                    </td>
                    <td className="text-sm font-medium text-slate-700">{req.headcount || '—'}</td>
                    <td className="text-sm text-slate-600">
                      {req.date_needed ? format(new Date(req.date_needed), 'dd MMM yyyy') : '—'}
                    </td>
                    <td className="text-sm text-slate-500 max-w-[200px] truncate">{req.location || '—'}</td>
                    <td className="text-sm text-slate-600">{req.category?.name || '—'}</td>
                    <td><StatusBadge status={req.status} /></td>
                    <td className="text-sm text-slate-500">{req.agent?.name || '—'}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        {req.status === 'pending' && (
                          <button
                            onClick={() => updateStatus(req.id, 'contacted')}
                            className="btn-secondary btn-sm"
                          >
                            <Phone size={12} /> Contact
                          </button>
                        )}
                        <button
                          onClick={() => { setSelectedReq(req); setLogModalOpen(true); }}
                          className="btn-ghost btn-sm"
                        >
                          <MessageSquare size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal isOpen={logModalOpen} onClose={() => setLogModalOpen(false)} title="Log Call">
        <div className="space-y-4">
          <div>
            <label className="input-label">Outcome</label>
            <select value={logOutcome} onChange={(e) => setLogOutcome(e.target.value)} className="select">
              <option value="no_answer">No Answer</option>
              <option value="interested">Interested</option>
              <option value="not_interested">Not Interested</option>
              <option value="follow_up">Follow Up</option>
              <option value="converted">Converted</option>
            </select>
          </div>
          <div>
            <label className="input-label">Notes</label>
            <textarea value={logNotes} onChange={(e) => setLogNotes(e.target.value)} className="input min-h-[100px]" placeholder="Call notes..." />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setLogModalOpen(false)} className="btn-secondary">Cancel</button>
            <button onClick={logCall} className="btn-primary">Save Log</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}


