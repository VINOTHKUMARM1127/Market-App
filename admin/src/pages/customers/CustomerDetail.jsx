import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { SkeletonDetailPage } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { ArrowLeft, User, ShoppingCart, Shield, AlertTriangle, Loader2 } from 'lucide-react';
import { format } from 'date-fns';

/**
 * Customer detail — verification override with required reason (rule 4.3).
 */
export default function CustomerDetail() {
  const { id } = useParams();
  const { profile, isSuperAdmin } = useAuth();
  const [customer, setCustomer] = useState(null);
  const [orders, setOrders] = useState([]);
  const [overrides, setOverrides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showOverride, setShowOverride] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();

  useEffect(() => { fetch(); }, [id]);

  async function fetch() {
    setLoading(true);
    const [c, o, ov] = await Promise.all([
      supabase.from('users').select('*').eq('id', id).single(),
      supabase.from('orders').select('id, status, total, created_at').eq('customer_id', id).order('created_at', { ascending: false }).limit(20),
      supabase.from('verification_overrides').select('*, admin:users!verification_overrides_overridden_by_fkey(name)').eq('user_id', id).order('created_at', { ascending: false }),
    ]);
    setCustomer(c.data);
    setOrders(o.data || []);
    setOverrides(ov.data || []);
    setLoading(false);
  }

  async function overrideVerification() {
    if (!reason.trim()) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('admin_override_verification', {
        p_user_id: id,
        p_reason: reason,
      });
      if (error) throw error;

      setShowOverride(false);
      setReason('');
      fetch();
    } catch (err) {
      console.error(err);
      alert('Override failed: ' + (err.message || 'Unknown error'));
    } finally { setSaving(false); }
  }

  async function deleteCustomer() {
    setDeleting(true);
    try {
      const { error } = await supabase.rpc('admin_delete_user', { target_user_id: id });
      if (error) throw error;
      navigate('/customers');
    } catch (err) {
      console.error(err);
      alert('Failed to delete customer: ' + err.message);
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  }

  if (loading) return <SkeletonDetailPage />;
  if (!customer) return <p className="text-center text-slate-500 py-16">Not found</p>;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-4">
        <Link to="/customers" className="btn-ghost btn-sm"><ArrowLeft size={16} /></Link>
        <h1 className="text-xl font-bold text-slate-800">{customer.name || 'Customer'}</h1>
        <StatusBadge status={customer.verification_status} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="glass-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2"><User size={16} /> Profile</h3>
          <div className="space-y-3">
            <div><p className="text-xs text-slate-500">Name</p><p className="text-sm text-slate-700">{customer.name || '—'}</p></div>
            <div><p className="text-xs text-slate-500">Phone</p><p className="text-sm text-slate-700">{customer.phone || '—'}</p></div>
            <div><p className="text-xs text-slate-500">Email</p><p className="text-sm text-slate-700">{customer.email || '—'}</p></div>
            <div><p className="text-xs text-slate-500">Joined</p><p className="text-sm text-slate-700">{format(new Date(customer.created_at), 'dd MMM yyyy')}</p></div>
          </div>
          <div className="pt-4 border-t border-slate-200">
            <button onClick={() => setShowDeleteConfirm(true)} className="btn-secondary btn-sm w-full border-red-500/20 text-red-400 hover:bg-red-500/10">
              Delete Customer
            </button>
          </div>
        </div>

        <div className="glass-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2"><Shield size={16} /> Verification</h3>
          <div className="space-y-3">
            <div><p className="text-xs text-slate-500">Current Status</p><StatusBadge status={customer.verification_status} /></div>
            {isSuperAdmin ? (
              <button onClick={() => setShowOverride(true)} className="btn-secondary btn-sm w-full">
                Manual Override
              </button>
            ) : (
              <p className="text-xs text-slate-400 italic text-center mt-2">Overrides require Super Admin</p>
            )}
          </div>
          {overrides.length > 0 && (
            <div className="pt-4 border-t border-slate-200">
              <p className="text-xs text-slate-500 mb-2">Override History</p>
              <div className="space-y-2">
                {overrides.map((o) => (
                  <div key={o.id} className="p-2 rounded-lg bg-white/[0.02] text-xs">
                    <p className="text-slate-600">{o.previous_status} → {o.new_status}</p>
                    <p className="text-slate-500">Reason: {o.reason}</p>
                    <p className="text-gray-600">By {o.admin?.name} • {format(new Date(o.created_at), 'dd MMM HH:mm')}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="glass-card p-6">
          <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2"><ShoppingCart size={16} /> Orders ({orders.length})</h3>
          {orders.length === 0 ? <p className="text-sm text-slate-500 text-center py-4">No orders</p> : (
            <div className="space-y-2">
              {orders.map((o) => (
                <Link key={o.id} to={`/orders/${o.id}`} className="flex items-center justify-between p-2 rounded-lg hover:bg-slate-50 transition-colors">
                  <div>
                    <span className="font-mono text-xs text-brand-400">{o.id.slice(0, 8)}</span>
                    <span className="ml-2"><StatusBadge status={o.status} /></span>
                  </div>
                  <span className="text-sm text-slate-600">₹{parseFloat(o.total).toLocaleString('en-IN')}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal isOpen={showOverride} onClose={() => setShowOverride(false)} title="Override Verification Status">
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-warning-500/10 border border-warning-500/20 flex items-start gap-2">
            <AlertTriangle size={16} className="text-warning-400 shrink-0 mt-0.5" />
            <p className="text-sm text-slate-600">This will change verification from <strong>{customer.verification_status}</strong> to <strong>{customer.verification_status === 'verified' ? 'non_verified' : 'verified'}</strong>. A reason is required for the audit log.</p>
          </div>
          <div><label className="input-label">Reason (required)</label><textarea className="input min-h-[80px]" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain why this override is needed..." required /></div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setShowOverride(false)} className="btn-secondary">Cancel</button>
            <button onClick={overrideVerification} disabled={!reason.trim() || saving} className="btn-primary">{saving ? <Loader2 size={14} className="animate-spin" /> : 'Override'}</button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={showDeleteConfirm} onClose={() => setShowDeleteConfirm(false)} title="Delete Customer">
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 flex items-start gap-2">
            <AlertTriangle size={16} className="text-red-400 shrink-0 mt-0.5" />
            <p className="text-sm text-slate-600">Are you sure you want to permanently delete <strong>{customer.name || 'this customer'}</strong>? This action cannot be undone and will delete all associated data.</p>
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setShowDeleteConfirm(false)} className="btn-secondary">Cancel</button>
            <button onClick={deleteCustomer} disabled={deleting} className="btn-primary bg-red-600 hover:bg-red-700 text-slate-800">{deleting ? <Loader2 size={14} className="animate-spin" /> : 'Delete Permanently'}</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}


