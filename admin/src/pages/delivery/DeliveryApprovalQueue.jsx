import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import {
  Truck, CheckCircle2, XCircle, FileCheck, MapPin,
  AlertCircle, ExternalLink, Loader2
} from 'lucide-react';
import { format } from 'date-fns';

import { useSignedKycUrl } from '../../hooks/useSignedKycUrl';

/**
 * Delivery Partner Approval Queue — rule 4.4
 * VISUALLY AND FUNCTIONALLY SEPARATE from store approvals.
 * Two automatic checks:
 *   1. Documents complete (aadhar_url AND license_url present)
 *   2. Location sharing currently active
 * Manual approval DISABLED unless BOTH checks pass.
 *
 * Rejection now carries a structured reason type alongside the free-text
 * reason. "Documents not clear" is the only type that unlocks the partner
 * app's self-serve "Reattach Documents" flow (see resubmit_delivery_documents
 * RPC, migration 020) — "Other" routes them to delete-and-restart instead,
 * since a document re-upload alone wouldn't fix it.
 */

const REASON_TYPES = [
  { value: 'documents_unclear', label: 'Documents not clear / incomplete' },
  { value: 'location_issue', label: 'Location inaccurate / needs resubmission' },
  { value: 'other', label: 'Other' },
];

function DocumentThumbnail({ source, label, onClick }) {
  const { url, loading, error } = useSignedKycUrl(source);
  
  if (!source) return null;

  return (
    <button onClick={() => onClick(url)} className="text-left group" disabled={loading || !url}>
      <span className="text-xs text-brand-400 mb-1 flex items-center gap-1">
        <FileCheck size={12} /> {label}
      </span>
      {loading ? (
        <div className="h-16 w-24 rounded-md border border-white/10 flex items-center justify-center bg-white/5">
          <Loader2 size={16} className="animate-spin text-slate-400" />
        </div>
      ) : error ? (
        <div className="h-16 w-24 rounded-md border border-danger-500/50 flex items-center justify-center bg-danger-500/10 text-danger-500 text-[10px] text-center p-1">
          Failed
        </div>
      ) : (
        <img src={url} alt={label} className="h-16 w-24 object-cover rounded-md border border-white/10 group-hover:border-brand-500 transition-colors" />
      )}
    </button>
  );
}

export default function DeliveryApprovalQueue() {
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rejectModal, setRejectModal] = useState(false);
  const [selected, setSelected] = useState(null);
  const [rejectReasonType, setRejectReasonType] = useState('documents_unclear');
  const [rejectReason, setRejectReason] = useState('');
  const [processing, setProcessing] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const toast = useToast();

  useEffect(() => { fetchPending(); }, []);

  async function fetchPending() {
    setLoading(true);
    const { data } = await supabase
      .from('delivery_partners')
      .select('*, user:users(email)')
      .eq('kyc_status', 'pending')
      .order('created_at', { ascending: true });
    setPartners(data || []);
    setLoading(false);
  }

  function documentsComplete(partner) {
    return !!(partner.aadhar_url && partner.license_url);
  }

  function canApprove(partner) {
    return documentsComplete(partner) && partner.location_sharing_active;
  }

  function openRejectModal(partner) {
    setSelected(partner);
    setRejectReasonType('documents_unclear');
    setRejectReason('');
    setRejectModal(true);
  }

  function closeRejectModal() {
    setRejectModal(false);
    setRejectReasonType('documents_unclear');
    setRejectReason('');
  }

  async function approve(partnerId) {
    setProcessing(true);
    try {
      const { error } = await supabase.from('delivery_partners').update({
        kyc_status: 'approved',
        verified: true,
      }).eq('id', partnerId);
      if (error) throw error;
      toast.success('Partner approved successfully.');
      fetchPending();
    } catch (err) {
      toast.error(err.message || 'Failed to approve partner.');
    } finally {
      setProcessing(false);
    }
  }

  async function reject() {
    if (!selected || !rejectReason.trim()) return;
    setProcessing(true);
    try {
      const { error } = await supabase.from('delivery_partners').update({
        kyc_status: 'rejected',
        rejection_reason_type: rejectReasonType,
        rejection_reason: rejectReason,
      }).eq('id', selected.id);
      if (error) throw error;
      toast.success('Partner rejected.');
      closeRejectModal();
      fetchPending();
    } catch (err) {
      toast.error(err.message || 'Failed to reject partner.');
    } finally {
      setProcessing(false);
    }
  }

  if (loading) return <SkeletonTable columns={5} rows={5} />;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Delivery Partner Approvals</h1>
        <p className="text-sm text-slate-500 mt-1">
          {partners.length} pending verification{partners.length !== 1 ? 's' : ''}
        </p>
        <div className="mt-3 p-3 rounded-xl bg-brand-500/10 border border-brand-500/20 text-xs text-brand-300">
          <AlertCircle size={14} className="inline mr-1" />
          Approval requires both automatic checks to pass (documents + location sharing) plus manual admin action.
        </div>
      </div>

      <div className="glass-card overflow-hidden">
        {partners.length === 0 ? (
          <EmptyState icon={Truck} title="No pending approvals" description="All delivery partners have been reviewed." />
        ) : (
          <div className="divide-y divide-white/[0.04]">
            {partners.map((partner) => {
              const docsOk = documentsComplete(partner);
              const locOk = partner.location_sharing_active;
              const approvable = canApprove(partner);

              return (
                <div key={partner.id} className="p-5 space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-brand-600/10 border border-brand-500/20 flex items-center justify-center shrink-0">
                      <Truck size={20} className="text-brand-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800">{partner.name}</p>
                      <p className="text-xs text-slate-500">{partner.phone} • {partner.user?.email || 'No email'}</p>
                    </div>
                    <span className="text-xs text-slate-500">
                      {format(new Date(partner.created_at), 'dd MMM yyyy')}
                    </span>
                  </div>

                  {/* Automatic check indicators */}
                  <div className="flex items-center gap-6 pl-16">
                    <div className="flex items-center gap-2">
                      {docsOk ? (
                        <CheckCircle2 size={16} className="text-success-400" />
                      ) : (
                        <XCircle size={16} className="text-danger-400" />
                      )}
                      <span className={`text-xs ${docsOk ? 'text-success-400' : 'text-danger-400'}`}>
                        Documents {docsOk ? 'Complete' : 'Incomplete'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {locOk ? (
                        <CheckCircle2 size={16} className="text-success-400" />
                      ) : (
                        <XCircle size={16} className="text-danger-400" />
                      )}
                      <span className={`text-xs ${locOk ? 'text-success-400' : 'text-danger-400'}`}>
                        Location Sharing {locOk ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    {/* Document links -> Inline Previews */}
                    <div className="flex gap-4 mt-2">
                      {partner.aadhar_url && (
                        <DocumentThumbnail 
                          source={partner.aadhar_url} 
                          label="Aadhar" 
                          onClick={setPreviewImage} 
                        />
                      )}
                      {partner.license_url && (
                        <DocumentThumbnail 
                          source={partner.license_url} 
                          label="License" 
                          onClick={setPreviewImage} 
                        />
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 pl-16">
                    <button
                      onClick={() => approve(partner.id)}
                      disabled={!approvable || processing}
                      className="btn-success btn-sm"
                      title={!approvable ? 'Both automatic checks must pass before approval' : 'Approve partner'}
                    >
                      <CheckCircle2 size={14} />
                      {approvable ? 'Approve' : 'Checks Required'}
                    </button>
                    <button
                      onClick={() => openRejectModal(partner)}
                      className="btn-danger btn-sm"
                    >
                      <XCircle size={14} /> Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal isOpen={rejectModal} onClose={closeRejectModal} title="Reject Delivery Partner">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Rejecting: <span className="font-medium text-slate-800">{selected?.name}</span></p>

          <div>
            <label className="input-label">Reason type</label>
            <div className="flex gap-2 mt-1">
              {REASON_TYPES.map((rt) => (
                <button
                  key={rt.value}
                  type="button"
                  onClick={() => setRejectReasonType(rt.value)}
                  className={`px-3 py-2 rounded-lg text-xs border transition-colors ${
                    rejectReasonType === rt.value
                      ? 'bg-brand-500/20 border-brand-500/40 text-brand-300'
                      : 'bg-white/5 border-white/10 text-slate-500 hover:text-slate-600'
                  }`}
                >
                  {rt.label}
                </button>
              ))}
            </div>
            {rejectReasonType === 'documents_unclear' && (
              <p className="text-[11px] text-slate-500 mt-2">
                The partner's app will show a "Reattach Documents" option so they can re-upload
                just their Aadhar/License and come straight back into this queue.
              </p>
            )}
            {rejectReasonType === 'location_issue' && (
              <p className="text-[11px] text-slate-500 mt-2">
                The partner's app will show a "Resend Location" option so they can recapture
                their GPS location and come straight back into this queue.
              </p>
            )}
            {rejectReasonType === 'other' && (
              <p className="text-[11px] text-slate-500 mt-2">
                The partner's app will not offer document reattachment or location resend for
                this reason — they'll see delete-and-restart instead.
              </p>
            )}
          </div>

          <div>
            <label className="input-label">Reason detail (required)</label>
            <textarea
              className="input min-h-[100px]"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={
                rejectReasonType === 'documents_unclear'
                  ? 'e.g. Aadhar photo is blurry, license image is cropped...'
                  : rejectReasonType === 'location_issue'
                  ? 'e.g. Location appears to be outside service area, GPS coordinates invalid...'
                  : 'Reason for rejection...'
              }
              required
            />
          </div>

          <div className="flex justify-end gap-3">
            <button onClick={closeRejectModal} className="btn-secondary">Cancel</button>
            <button onClick={reject} disabled={!rejectReason.trim() || processing} className="btn-danger">
              {processing ? <Loader2 size={14} className="animate-spin" /> : 'Reject'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Image Preview Modal */}
      <Modal isOpen={!!previewImage} onClose={() => setPreviewImage(null)} title="Document Preview">
        <div className="flex justify-center items-center">
          <img src={previewImage} alt="Preview" className="max-w-full max-h-[80vh] rounded-md object-contain" />
        </div>
      </Modal>
    </div>
  );
}


