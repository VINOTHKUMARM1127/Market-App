import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { SkeletonDetailPage } from '../../components/ui/States';
import { ArrowLeft, Truck, FileCheck, MapPin, CheckCircle2, XCircle } from 'lucide-react';
import { format } from 'date-fns';
import { useSignedKycUrl } from '../../hooks/useSignedKycUrl';

function DocumentLink({ source, label }) {
  const { url, loading, error } = useSignedKycUrl(source);

  if (!source) return null;

  if (loading) {
    return <span className="flex items-center gap-2 text-sm text-slate-400"><FileCheck size={14} /> Loading {label}...</span>;
  }

  if (error || !url) {
    return <span className="flex items-center gap-2 text-sm text-danger-500"><FileCheck size={14} /> Failed to load {label}</span>;
  }

  return (
    <a href={url} target="_blank" rel="noopener" className="flex items-center gap-2 text-sm text-brand-400 hover:underline">
      <FileCheck size={14} /> View {label}
    </a>
  );
}

export default function DeliveryPartnerDetail() {
  const { id } = useParams();
  const [partner, setPartner] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      supabase.from('delivery_partners').select('*, user:users(email)').eq('id', id).single(),
      supabase.from('delivery_assignments').select('*, order:orders(id, total, status)').eq('partner_id', id).order('created_at', { ascending: false }).limit(20),
    ]).then(([p, a]) => {
      setPartner(p.data);
      setAssignments(a.data || []);
      setLoading(false);
    });
  }, [id]);

  if (loading) return <SkeletonDetailPage />;
  if (!partner) return <p className="text-center text-slate-500 py-16">Partner not found</p>;

  const docsOk = !!(partner.aadhar_url && partner.license_url);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-4">
        <Link to="/delivery" className="btn-ghost btn-sm"><ArrowLeft size={16} /></Link>
        <div>
          <div className="flex items-center gap-3"><h1 className="text-xl font-bold text-slate-800">{partner.name}</h1><StatusBadge status={partner.kyc_status} />{partner.verified && <span className="badge badge-success">Verified</span>}</div>
          <p className="text-sm text-slate-500 mt-0.5">{partner.phone}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="glass-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-700">Profile Details</h3>
          <div className="space-y-3">
            <div><p className="text-xs text-slate-500">Email</p><p className="text-sm text-slate-700">{partner.user?.email || '—'}</p></div>
            <div><p className="text-xs text-slate-500">Phone</p><p className="text-sm text-slate-700">{partner.phone || '—'}</p></div>
            <div><p className="text-xs text-slate-500">Registered Location</p><p className="text-sm font-mono text-slate-600">{partner.current_lat ? `${partner.current_lat}, ${partner.current_lng}` : '—'}</p></div>
          </div>
          
          <h3 className="text-sm font-semibold text-slate-700 pt-4">Automatic Checks</h3>
          <div className="space-y-3">
            <div className="flex items-center gap-2">{docsOk ? <CheckCircle2 size={16} className="text-success-400" /> : <XCircle size={16} className="text-danger-400" />}<span className="text-sm">{docsOk ? 'Documents Complete' : 'Documents Incomplete'}</span></div>
            <div className="flex items-center gap-2">{partner.location_sharing_active ? <CheckCircle2 size={16} className="text-success-400" /> : <XCircle size={16} className="text-danger-400" />}<span className="text-sm">{partner.location_sharing_active ? 'Location Sharing Active' : 'Location Sharing Inactive'}</span></div>
          </div>
          <h3 className="text-sm font-semibold text-slate-700 pt-4">Documents</h3>
          {partner.aadhar_url && <DocumentLink source={partner.aadhar_url} label="Aadhar" />}
          {partner.license_url && <DocumentLink source={partner.license_url} label="License" />}
        </div>

        <div className="lg:col-span-2 glass-card p-6">
          <h3 className="text-sm font-semibold text-slate-700 mb-4">Delivery History ({assignments.length})</h3>
          {assignments.length === 0 ? <p className="text-sm text-slate-500 text-center py-8">No deliveries yet</p> : (
            <table className="data-table">
              <thead><tr><th>Order</th><th>Status</th><th>Amount</th><th>Date</th></tr></thead>
              <tbody>
                {assignments.map((a) => (
                  <tr key={a.id}>
                    <td><Link to={`/orders/${a.order_id}`} className="font-mono text-xs text-brand-400 hover:underline">{a.order_id.slice(0, 8)}</Link></td>
                    <td><StatusBadge status={a.status} /></td>
                    <td className="text-sm text-slate-700">₹{parseFloat(a.order?.total || 0).toLocaleString('en-IN')}</td>
                    <td className="text-xs text-slate-500">{format(new Date(a.created_at), 'dd MMM yyyy')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}


