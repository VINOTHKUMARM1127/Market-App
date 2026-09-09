import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { StatusBadge, SectionBadge } from '../../components/shared/StatusBadge';
import { SkeletonDetailPage } from '../../components/ui/States';
import {
  ArrowLeft, Package, User, MapPin, CreditCard, Truck,
  Clock, CheckCircle2, Circle, AlertCircle
} from 'lucide-react';
import { format } from 'date-fns';

const STATUS_STEPS = ['pending', 'confirmed', 'processing', 'ready', 'out_for_delivery', 'delivered'];

export default function OrderDetail() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [delivery, setDelivery] = useState(null);
  const [availablePartners, setAvailablePartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [assigning, setAssigning] = useState(false);

  useEffect(() => {
    fetchOrder();
  }, [id]);

  async function fetchOrder() {
    setLoading(true);
    try {
      const [orderRes, itemsRes, historyRes, deliveryRes] = await Promise.all([
        supabase
          .from('orders')
          .select(`
            *,
            customer:users!orders_customer_id_fkey(id, name, phone, email, verification_status),
            section:sections(name, theme_color),
            store:stores(id, name, fulfillment_mode),
            payments(status, method)
          `)
          .eq('id', id)
          .single(),
        supabase
          .from('order_items')
          .select('*, product:products(name)')
          .eq('order_id', id),
        supabase
          .from('order_status_history')
          .select('*')
          .eq('order_id', id)
          .order('created_at', { ascending: true }),
        supabase
          .from('delivery_assignments')
          .select('*, partner:delivery_partners(name, phone)')
          .eq('order_id', id)
          .maybeSingle(),
      ]);

      setOrder(orderRes.data);
      setItems(itemsRes.data || []);
      setHistory(historyRes.data || []);
      setDelivery(deliveryRes.data);

      // Fetch available partners if ready and unassigned
      if (orderRes.data?.status === 'ready' && !deliveryRes.data) {
        const { data: partners } = await supabase.rpc('available_delivery_partners');
        setAvailablePartners(partners || []);
      }
    } catch (err) {
      console.error('Failed to fetch order:', err);
    } finally {
      setLoading(false);
    }
  }

  async function adminUpdateStatus(newStatus) {
    if (!confirm(`Are you sure you want to change status to ${newStatus}?`)) return;
    try {
      const { error } = await supabase.rpc('admin_update_order_status', {
        p_order_id: order.id,
        p_new_status: newStatus
      });
      if (error) throw error;
      fetchOrder();
    } catch (err) {
      console.error('Failed to update status:', err);
      alert('Error updating status: ' + err.message);
    }
  }

  async function handleAssignPartner(partnerId) {
    if (!confirm('Assign this order to the selected delivery partner?')) return;
    setAssigning(true);
    try {
      const { error } = await supabase.rpc('assign_delivery_partner', {
        p_order_id: order.id,
        p_partner_id: partnerId
      });
      if (error) throw error;
      fetchOrder();
    } catch (err) {
      console.error('Failed to assign partner:', err);
      alert('Error assigning partner: ' + err.message);
    } finally {
      setAssigning(false);
    }
  }

  if (loading) return <SkeletonDetailPage />;
  if (!order) return <div className="text-center text-slate-500 py-16">Order not found</div>;

  const currentStepIndex = STATUS_STEPS.indexOf(order.status);
  const isCancelled = order.status === 'cancelled';

  const isAdminManaged = !order.store_id || order.store?.fulfillment_mode === 'commission_only';
  let allowedNextStatuses = [];
  if (order.status === 'pending') allowedNextStatuses = ['confirmed', 'cancelled'];
  else if (order.status === 'confirmed') allowedNextStatuses = ['processing', 'cancelled'];
  else if (order.status === 'processing') allowedNextStatuses = ['ready', 'cancelled'];

  // Business rule 4.2: Show true fulfilling party vs attributed store
  function getFulfillingParty() {
    if (!order.store_id) return 'Owner Stock';
    if (order.order_source === 'partner_commission') return 'Owner Stock';
    if (order.order_source === 'partner_self') return order.store?.name;
    return order.store?.name;
  }

  const payment = order.payments?.[0];
  const isAwaitingPayment = order.status === 'pending' && order.payment_method === 'razorpay' && payment?.status !== 'captured';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link to="/orders" className="btn-ghost btn-sm">
          <ArrowLeft size={16} />
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-slate-800">
              Order <span className="font-mono text-brand-400">{order.id.slice(0, 8)}</span>
            </h1>
            <StatusBadge status={order.status} />
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            {format(new Date(order.created_at), 'dd MMM yyyy, HH:mm')}
          </p>
        </div>
      </div>

      {/* Status Timeline */}
      <div className="glass-card p-6">
        <h3 className="text-sm font-semibold text-slate-700 mb-6">Order Progress</h3>
        {isCancelled ? (
          <div className="flex items-center gap-3 p-4 rounded-xl bg-danger-500/10 border border-danger-500/20">
            <AlertCircle size={20} className="text-danger-400" />
            <span className="text-sm text-danger-400 font-medium">This order was cancelled</span>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {STATUS_STEPS.map((step, i) => {
              const isCompleted = i <= currentStepIndex;
              const isCurrent = i === currentStepIndex;
              return (
                <div key={step} className="flex items-center flex-1">
                  <div className="flex flex-col items-center flex-1">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                        isCompleted
                          ? 'bg-success-500 shadow-lg shadow-success-500/30'
                          : 'bg-surface-800 border border-white/[0.08]'
                      } ${isCurrent ? 'ring-4 ring-success-500/20' : ''}`}
                    >
                      {isCompleted ? (
                        <CheckCircle2 size={16} className="text-white" />
                      ) : (
                        <Circle size={16} className="text-gray-600" />
                      )}
                    </div>
                    <span className={`text-[10px] mt-2 capitalize ${
                      isCompleted ? 'text-slate-700 font-medium' : 'text-gray-600'
                    }`}>
                      {step.replace(/_/g, ' ')}
                    </span>
                  </div>
                  {i < STATUS_STEPS.length - 1 && (
                    <div className={`h-[2px] flex-1 mx-1 rounded ${
                      i < currentStepIndex ? 'bg-success-500' : 'bg-surface-700'
                    }`} />
                  )}
                </div>
              );
            })}
          </div>
        )}
        
        {isAdminManaged && allowedNextStatuses.length > 0 && !isCancelled && (
          <div className="mt-6 pt-6 border-t border-slate-100 flex items-center justify-end gap-3">
            <span className="text-sm text-slate-500 mr-auto">Admin Actions:</span>
            {allowedNextStatuses.includes('confirmed') && (
              <div className="relative group">
                <button 
                  onClick={() => adminUpdateStatus('confirmed')} 
                  className="btn-primary btn-sm"
                  disabled={isAwaitingPayment}
                  style={isAwaitingPayment ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                >
                  Confirm Order
                </button>
                {isAwaitingPayment && (
                  <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-48 p-2 bg-slate-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none text-center">
                    Waiting for customer's online payment...
                  </div>
                )}
              </div>
            )}
            {allowedNextStatuses.includes('processing') && (
              <button onClick={() => adminUpdateStatus('processing')} className="btn-primary btn-sm">
                Move to Processing
              </button>
            )}
            {allowedNextStatuses.includes('ready') && (
              <button onClick={() => adminUpdateStatus('ready')} className="btn-success btn-sm">
                Mark as Ready
              </button>
            )}
            {allowedNextStatuses.includes('cancelled') && (
              <button onClick={() => adminUpdateStatus('cancelled')} className="btn-ghost btn-sm text-danger-500">
                Cancel Order
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main info */}
        <div className="lg:col-span-2 space-y-6">
          {/* Fulfillment info — rule 4.2 */}
          <div className="glass-card p-6">
            <h3 className="text-sm font-semibold text-slate-700 mb-4">Fulfillment Details</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-slate-500 mb-1">Order Source</p>
                <StatusBadge status={order.order_source} />
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">Section</p>
                {order.section?.name && <SectionBadge section={order.section.name} />}
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">Fulfilling Party</p>
                <p className="text-sm font-medium text-slate-800">{getFulfillingParty()}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">Attributed Store</p>
                <p className="text-sm text-slate-600">
                  {order.store?.name || '—'}
                  {order.store?.fulfillment_mode && (
                    <span className="ml-2"><StatusBadge status={order.store.fulfillment_mode} /></span>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Order items */}
          <div className="glass-card p-6">
            <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2">
              <Package size={16} /> Items ({items.length})
            </h3>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="text-right">Qty</th>
                  <th className="text-right">Price</th>
                  <th className="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="text-slate-700">{item.product?.name || item.product_name}</td>
                    <td className="text-right text-slate-600">{item.quantity}</td>
                    <td className="text-right text-slate-500">₹{parseFloat(item.unit_price).toLocaleString('en-IN')}</td>
                    <td className="text-right font-medium text-slate-700">₹{parseFloat(item.total_price).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-white/[0.08]">
                  <td colSpan={3} className="text-right text-sm text-slate-500 font-medium">Subtotal</td>
                  <td className="text-right font-semibold text-slate-800">
                    ₹{parseFloat(order.total).toLocaleString('en-IN')}
                  </td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-right text-sm text-slate-500">Delivery</td>
                  <td className="text-right text-slate-600">₹{parseFloat(order.delivery_charge).toLocaleString('en-IN')}</td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-right text-sm text-slate-500">Platform fee</td>
                  <td className="text-right text-slate-600">₹{parseFloat(order.platform_fee).toLocaleString('en-IN')}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Status History */}
          <div className="glass-card p-6">
            <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2">
              <Clock size={16} /> Status History
            </h3>
            <div className="space-y-0">
              {history.map((h, i) => (
                <div key={h.id} className="timeline-item">
                  <div className={`timeline-dot ${
                    i === history.length - 1 ? 'bg-brand-600' : 'bg-surface-700'
                  }`}>
                    <div className={`w-2 h-2 rounded-full ${
                      i === history.length - 1 ? 'bg-white' : 'bg-gray-400'
                    }`} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={h.status} />
                      <span className="text-xs text-slate-500">
                        {format(new Date(h.created_at), 'dd MMM yyyy, HH:mm')}
                      </span>
                    </div>
                    {h.notes && <p className="text-xs text-slate-500 mt-1">{h.notes}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Customer info */}
          <div className="glass-card p-6">
            <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2">
              <User size={16} /> Customer
            </h3>
            <div className="space-y-3">
              <div>
                <p className="text-xs text-slate-500">Name</p>
                <p className="text-sm text-slate-700">{order.customer?.name || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Phone</p>
                <p className="text-sm text-slate-700">{order.customer?.phone || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Email</p>
                <p className="text-sm text-slate-700">{order.customer?.email || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Verification</p>
                <StatusBadge status={order.customer?.verification_status || 'non_verified'} />
              </div>
            </div>
          </div>

          {/* Payment */}
          <div className="glass-card p-6">
            <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2">
              <CreditCard size={16} /> Payment
            </h3>
            <div className="space-y-3">
              <div>
                <p className="text-xs text-slate-500">Method</p>
                <div className="flex items-center gap-2 mt-1">
                  <p className="text-sm text-slate-700 uppercase">{order.payment_method || '—'}</p>
                  {order.payment_method === 'razorpay' && payment?.status === 'captured' && <StatusBadge status="paid" />}
                  {order.payment_method === 'razorpay' && payment?.status === 'failed' && <StatusBadge status="failed" />}
                  {isAwaitingPayment && <StatusBadge status="awaiting_payment" />}
                  {order.payment_method === 'cod' && <StatusBadge status="cod" />}
                </div>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total</p>
                <p className="text-lg font-bold text-slate-800">
                  ₹{parseFloat(order.total).toLocaleString('en-IN')}
                </p>
              </div>
            </div>
          </div>

          {/* Delivery */}
          <div className="glass-card p-6">
            <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2">
              <Truck size={16} /> Delivery
            </h3>
            <div className="space-y-3">
              <div>
                <p className="text-xs text-slate-500">Address</p>
                <p className="text-sm text-slate-700">{order.delivery_address || '—'}</p>
              </div>
              {delivery && (
                <>
                  <div>
                    <p className="text-xs text-slate-500">Partner</p>
                    <p className="text-sm text-slate-700">{delivery.partner?.name}</p>
                    <p className="text-xs text-slate-500">{delivery.partner?.phone}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Status</p>
                    <StatusBadge status={delivery.status} />
                  </div>
                  {delivery.otp && (
                    <div>
                      <p className="text-xs text-slate-500">OTP</p>
                      <p className="text-sm font-mono text-brand-400">{delivery.otp}</p>
                    </div>
                  )}
                </>
              )}
              {!delivery && (
                <>
                  <p className="text-sm text-slate-500">No delivery partner assigned</p>
                  
                  {order.status === 'ready' && availablePartners.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-slate-100">
                      <p className="text-xs font-semibold text-slate-700 mb-3">Available Partners Online</p>
                      <div className="space-y-2 max-h-60 overflow-y-auto pr-2">
                        {availablePartners.map(p => (
                          <div key={p.id} className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                            <div className="flex justify-between items-start mb-2">
                              <div>
                                <p className="text-sm font-medium text-slate-800">{p.name}</p>
                                <p className="text-xs text-slate-500">{p.phone}</p>
                              </div>
                              <MapPin size={14} className="text-success-500" />
                            </div>
                            <button
                              onClick={() => handleAssignPartner(p.id)}
                              disabled={assigning}
                              className="w-full btn-primary btn-sm py-1.5 mt-1"
                            >
                              Assign
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {order.status === 'ready' && availablePartners.length === 0 && (
                    <div className="mt-2 p-3 bg-warning-500/10 border border-warning-500/20 rounded-lg">
                      <p className="text-xs text-warning-700 font-medium text-center">No verified delivery partners online right now.</p>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


