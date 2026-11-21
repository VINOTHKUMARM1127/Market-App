import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { FileText, Phone, Clock, User, MessageSquare } from 'lucide-react';
import { format } from 'date-fns';

/**
 * Service Requests queue — telecalling-scoped via RLS (rule 4.7).
 * Telecalling staff only sees requests in their granted categories.
 * This is enforced by RLS on the database, not just UI filtering.
 */
export default function ServiceRequests() {
  const { isTelecalling, profile } = useAuth();
  const toast = useToast();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedReq, setSelectedReq] = useState(null);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logNotes, setLogNotes] = useState('');
  const [logOutcome, setLogOutcome] = useState('no_answer');
  const [statusFilter, setStatusFilter] = useState('');
  const [assignment, setAssignment] = useState(null);
  const [assigning, setAssigning] = useState(false);
  const [providerId, setProviderId] = useState('');
  const [loadError, setLoadError] = useState(null);
  const [appointment, setAppointment] = useState(null);
  const [appointmentTime, setAppointmentTime] = useState('');
  const [appointmentAction, setAppointmentAction] = useState('reschedule');
  const [appointmentBusy, setAppointmentBusy] = useState(false);
  const [appointmentError, setAppointmentError] = useState(null);

  useEffect(() => { fetchRequests(); }, [statusFilter]);

  async function fetchRequests() {
    setLoading(true);
    setLoadError(null);
    try {
      // RLS automatically scopes this for telecalling users
      let query = supabase
        .from('service_requests')
        .select(`
          *,
          customer:users!service_requests_customer_id_fkey(name, phone),
          category:categories(name),
          agent:users!service_requests_assigned_agent_id_fkey(name)
        `)
        .order('created_at', { ascending: false });

      if (statusFilter) query = query.eq('status', statusFilter);

      const { data, error } = await query;
      if (error) throw error;
      setRequests(data || []);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function updateStatus(reqId, newStatus) {
    try {
      const updates = { status: newStatus };
      if (newStatus === 'contacted' && isTelecalling) {
        updates.assigned_agent_id = profile.id;
      }
      const { error } = await supabase
        .from('service_requests')
        .update(updates)
        .eq('id', reqId);
      if (error) throw error;
      fetchRequests();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function logCall() {
    if (!selectedReq) return;
    try {
      const { error } = await supabase.from('call_logs').insert({
        lead_id: selectedReq.id,
        lead_type: 'service_request',
        agent_id: profile.id,
        outcome: logOutcome,
        notes: logNotes,
      });
      if (error) throw error;
      setLogModalOpen(false);
      setLogNotes('');
      setLogOutcome('no_answer');
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function openAssignment(request) {
    setProviderId(request.provider_id || '');
    setAssignment({ request, candidates: null });
    const { data, error } = await supabase.rpc('service_provider_candidates', { p_request_id: request.id });
    setAssignment((current) => current?.request.id === request.id
      ? { ...current, candidates: data || [], error: error?.message }
      : current);
  }

  async function assignProvider(event) {
    event.preventDefault();
    if (!assignment || !providerId || assigning) return;
    setAssigning(true);
    try {
      const { error } = await supabase.rpc('assign_service_request', {
        p_request_id: assignment.request.id,
        p_provider_id: providerId,
      });
      if (error) throw error;
      setAssignment(null);
      toast.success('Provider assigned');
      await fetchRequests();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setAssigning(false);
    }
  }

  function openAppointment(request) {
    setAppointment(request);
    setAppointmentTime(request.scheduled_at ? format(new Date(request.scheduled_at), "yyyy-MM-dd'T'HH:mm") : '');
    setAppointmentAction(request.status === 'in_progress' && request.provider_response === 'accepted' ? 'reschedule' : 'cancel');
    setAppointmentError(null);
  }

  async function saveAppointment(event) {
    event.preventDefault();
    setAppointmentError(null);
    const date = appointmentAction === 'reschedule' ? new Date(appointmentTime) : null;
    if (date && (!Number.isFinite(date.getTime()) || date <= new Date())) {
      setAppointmentError('Choose a future appointment time.');
      return;
    }
    setAppointmentBusy(true);
    try {
      const { error } = await supabase.rpc('change_service_appointment', {
        p_request_id: appointment.id, p_action: appointmentAction, p_scheduled_at: date?.toISOString() ?? null,
      });
      if (error) throw error;
      setAppointment(null);
      toast.success('Service request updated.');
      await fetchRequests();
    } catch (error) {
      setAppointmentError(error.message || 'Could not update the appointment.');
    } finally {
      setAppointmentBusy(false);
    }
  }

  if (loading) return <SkeletonTable columns={9} rows={5} />;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Service Requests</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isTelecalling ? 'Showing requests in your assigned categories' : 'All service requests'}
          </p>
        </div>
      </div>

      {loadError && (
        <p role="alert" className="text-red-700">
          {loadError} <button className="btn-secondary btn-sm" onClick={fetchRequests}>Retry</button>
        </p>
      )}
      {/* Filter */}
      <div className="glass-card p-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="select min-w-[150px]"
        >
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="contacted">Contacted</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <div className="glass-card overflow-hidden">
        {requests.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No service requests"
            description={isTelecalling ? "No requests in your assigned categories." : "No service requests yet."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Service</th>
                  <th>Phone</th>
                  <th>Preferred Time</th>
                  <th>Status</th>
                  <th>Assigned To</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((req) => (
                  <tr key={req.id}>
                    <td className="text-sm text-slate-700">{req.customer?.name || req.phone}</td>
                    <td className="text-sm text-slate-600">{req.category?.name || '—'}</td>
                    <td className="text-sm text-slate-600">{req.phone || '—'}</td>
                    <td className="text-sm text-slate-500">
                      {req.preferred_time
                        ? format(new Date(req.preferred_time), 'dd MMM, HH:mm')
                        : '—'}
                    </td>
                    <td>
                      <StatusBadge status={req.status} />
                      {req.provider_response && <p className="text-xs mt-1">Provider {req.provider_response}</p>}
                      {req.scheduled_at && <p className="text-xs mt-1">{format(new Date(req.scheduled_at), 'dd MMM, HH:mm')}</p>}
                    </td>
                    <td className="text-sm text-slate-500">{req.agent?.name || '—'}</td>
                    <td className="text-xs text-slate-500">
                      {format(new Date(req.created_at), 'dd MMM')}
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-2">
                        {['pending', 'contacted'].includes(req.status) && (
                          <button type="button" onClick={() => openAssignment(req)} className="btn-primary btn-sm">
                            {req.provider_id ? 'Reassign Provider' : 'Assign Provider'}
                          </button>
                        )}
                        {['pending', 'contacted', 'in_progress'].includes(req.status) && (
                          <button type="button" onClick={() => openAppointment(req)} className="btn-secondary btn-sm">
                            {req.status === 'in_progress' ? 'Manage Appointment' : 'Cancel Request'}
                          </button>
                        )}
                        {req.status === 'pending' && (
                          <button
                            onClick={() => updateStatus(req.id, 'contacted')}
                            className="btn-secondary btn-sm"
                          >
                            <Phone size={12} />
                            Contact
                          </button>
                        )}
                        <button
                          onClick={() => { setSelectedReq(req); setLogModalOpen(true); }}
                          className="btn-ghost btn-sm"
                        >
                          <MessageSquare size={12} />
                          Log Call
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

      <Modal isOpen={Boolean(assignment)} onClose={() => !assigning && setAssignment(null)} title="Assign Service Provider">
        <form onSubmit={assignProvider} className="space-y-4">
          {assignment?.error ? <p role="alert">{assignment.error}</p>
            : !assignment?.candidates ? <p>Loading approved providers…</p>
            : assignment.candidates.length === 0 ? <p>No approved providers offer this service.</p>
            : (
              <label className="block">
                <span className="input-label">Provider</span>
                <select required className="select" value={providerId} onChange={(event) => setProviderId(event.target.value)}>
                  <option value="">Choose a provider</option>
                  {assignment.candidates.map((provider) => (
                    <option key={provider.id} value={provider.id}>{provider.name}</option>
                  ))}
                </select>
              </label>
            )}
          <button type="submit" disabled={!providerId || assigning || !assignment?.candidates?.length} className="btn-primary">
            {assigning ? 'Assigning…' : 'Assign Provider'}
          </button>
        </form>
      </Modal>

      <Modal isOpen={Boolean(appointment)} onClose={() => !appointmentBusy && setAppointment(null)} title="Manage Service Appointment">
        <form onSubmit={saveAppointment} className="space-y-4">
          <label className="block">
            <span className="input-label">Action</span>
            <select className="select" value={appointmentAction} onChange={(event) => setAppointmentAction(event.target.value)}>
              {appointment?.status === 'in_progress' && appointment.provider_response === 'accepted' && (
                <>
                  <option value="reschedule">Reschedule appointment</option>
                  <option value="release">Release for reassignment</option>
                </>
              )}
              <option value="cancel">Cancel service request</option>
            </select>
          </label>
          {appointmentAction === 'reschedule' && (
            <label className="block">
              <span className="input-label">New appointment time (local time)</span>
              <input className="input" type="datetime-local" required value={appointmentTime}
                onChange={(event) => setAppointmentTime(event.target.value)} />
            </label>
          )}
          {appointmentError && <p role="alert" className="text-sm text-red-700">{appointmentError}</p>}
          <button type="submit" disabled={appointmentBusy} className="btn-primary">
            {appointmentBusy ? 'Saving…' : 'Apply Change'}
          </button>
        </form>
      </Modal>

      {/* Log Call Modal */}
      <Modal
        isOpen={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        title="Log Call"
      >
        <div className="space-y-4">
          <div>
            <label className="input-label">Outcome</label>
            <select
              value={logOutcome}
              onChange={(e) => setLogOutcome(e.target.value)}
              className="select"
            >
              <option value="no_answer">No Answer</option>
              <option value="interested">Interested</option>
              <option value="not_interested">Not Interested</option>
              <option value="follow_up">Follow Up</option>
              <option value="converted">Converted</option>
            </select>
          </div>
          <div>
            <label className="input-label">Notes</label>
            <textarea
              value={logNotes}
              onChange={(e) => setLogNotes(e.target.value)}
              className="input min-h-[100px]"
              placeholder="Call notes..."
            />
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


