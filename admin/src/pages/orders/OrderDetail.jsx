import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import supabase, { liveChannel } from '../../lib/supabase';
import { StatusBadge, SectionBadge } from '../../components/shared/StatusBadge';
import { SkeletonDetailPage } from '../../components/ui/States';
import LiveDeliveryMap from '../../components/LiveDeliveryMap';
import {
  ArrowLeft, Package, User, MapPin, CreditCard, Truck,
  Clock, CheckCircle2, Circle, AlertCircle, Radio, Loader2, X
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';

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
  const [visibilityBusy, setVisibilityBusy] = useState(false);

  useEffect(() => {
    fetchOrder();
  }, [id]);

  // ── Realtime subscription scoped to this order ─────────────────
  useEffect(() => {
    if (!id) return;
    let debounceTimer = null;
    const debouncedRefetch = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => fetchOrder(), 400);
    };

    const channel = liveChannel(`order-detail-${id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` },
        debouncedRefetch
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'delivery_assignments', filter: `order_id=eq.${id}` },
        debouncedRefetch
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'delivery_assignments', filter: `order_id=eq.${id}` },
        debouncedRefetch
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'delivery_assignments', filter: `order_id=eq.${id}` },
        debouncedRefetch
      )
      .subscribe();

    return () => {
      clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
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
            store:stores(id, name, fulfillment_mode, is_admin_store),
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
          .neq('status', 'cancelled')
          .order('created_at', { ascending: false })
          .limit(1)
      ]);

      setOrder(orderRes.data);
      setItems(itemsRes.data || []);
      setHistory(historyRes.data || []);
      const activeDelivery = deliveryRes.data?.[0] || null;
      setDelivery(activeDelivery);

      // Fetch available partners if ready and unassigned
      if (orderRes.data?.status === 'ready' && !activeDelivery) {
        const { data: partners } = await supabase.rpc('available_delivery_partners', { p_order_id: id });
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

  async function handleReleasePartner() {
    if (!confirm('Release this delivery assignment? The order will go back to hidden (None) state.')) return;
    try {
      const { error } = await supabase.rpc('release_delivery_assignment', {
        p_assignment_id: delivery.id,
        p_reason: 'Released by admin'
      });
      if (error) throw error;
      fetchOrder();
    } catch (err) {
      console.error('Failed to release partner:', err);
      alert('Error releasing partner: ' + err.message);
    }
  }

  async function handleSetVisibility(mode) {
    if (mode === 'open' && !confirm('Open this order to all nearby delivery partners?')) return;
    setVisibilityBusy(true);
    try {
      const { error } = await supabase.rpc('admin_set_order_driver_visibility', {
        p_order_id: order.id,
        p_mode: mode
      });
      if (error) throw error;
      fetchOrder();
    } catch (err) {
      console.error('Failed to set visibility:', err);
      alert('Error: ' + err.message);
    } finally {
      setVisibilityBusy(false);
    }
  }

  // Initialize tab state from the order's driver_visibility
  const [showPartnerList, setShowPartnerList] = useState(false);
  const [earningInput, setEarningInput] = useState('');
  const [savingEarning, setSavingEarning] = useState(false);

  // Sync tab with order data when it loads/changes
  useEffect(() => {
    if (order) {
      setShowPartnerList(order.driver_visibility === 'specific' || order.driver_visibility === 'none');
      setEarningInput(order.delivery_partner_earning?.toString() || '0');
    }
  }, [order?.driver_visibility, order?.delivery_partner_earning]);

  async function handleSetEarning() {
    setSavingEarning(true);
    try {
      const { error } = await supabase.rpc('admin_set_delivery_partner_earning', {
        p_order_id: order.id,
        p_earning: parseFloat(earningInput) || 0
      });
      if (error) throw error;
      fetchOrder();
    } catch (err) {
      console.error('Failed to update earning:', err);
      alert('Error: ' + err.message);
    } finally {
      setSavingEarning(false);
    }
  }

  if (loading) return <SkeletonDetailPage />;
  if (!order) return <div className="text-center text-slate-500 py-16">Order not found</div>;

  const currentStepIndex = STATUS_STEPS.indexOf(order.status);
  const isCancelled = order.status === 'cancelled';

  const isAdminManaged = order.store?.is_admin_store || order.store?.fulfillment_mode === 'commission_only';
  let allowedNextStatuses = [];
  if (order.status === 'pending') allowedNextStatuses = ['confirmed', 'cancelled'];
  else if (order.status === 'confirmed') allowedNextStatuses = ['processing', 'cancelled'];
  else if (order.status === 'processing') allowedNextStatuses = ['ready', 'cancelled'];

  // Business rule 4.2: Show true fulfilling party vs attributed store
  function getFulfillingParty() {
    if (order.store?.is_admin_store) return 'Owner Stock';
    if (order.order_source === 'partner_commission') return 'Owner Stock';
    if (order.order_source === 'partner_self') return order.store?.name;
    return order.store?.name;
  }

  const payment = order.payments?.[0];
  const isAwaitingPayment = order.status === 'pending' && order.payment_method === 'razorpay' && payment?.status !== 'captured';
  const isOrderOpen = order.driver_visibility === 'open';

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
                  {order.store?.is_admin_store ? '—' : (order.store?.name || '—')}
                  {!order.store?.is_admin_store && order.store?.fulfillment_mode && (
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
              {/* Earning Control */}
              <div className="bg-brand-50 p-3 rounded-lg border border-brand-100 mb-2">
                <p className="text-xs font-semibold text-brand-700 mb-2">Delivery Partner Earning (₹)</p>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="input-field flex-1 !py-1.5 !text-sm"
                    value={earningInput}
                    onChange={(e) => setEarningInput(e.target.value)}
                    disabled={savingEarning || order.status === 'delivered' || order.status === 'cancelled'}
                  />
                  <button
                    onClick={handleSetEarning}
                    disabled={savingEarning || order.status === 'delivered' || order.status === 'cancelled' || parseFloat(earningInput) === order.delivery_partner_earning}
                    className="btn-primary py-1.5 px-3 text-sm rounded-lg whitespace-nowrap"
                  >
                    {savingEarning ? 'Saving...' : 'Save'}
                  </button>
                </div>
                <p className="text-[10px] text-brand-600/70 mt-1">
                  Amount the partner earns after successful delivery.
                </p>
              </div>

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
                  {delivery.status !== 'delivered' && delivery.status !== 'cancelled' && (
                    <>
                      <button 
                        onClick={handleReleasePartner}
                        className="btn-ghost btn-sm text-danger-500 mt-2 w-full border border-danger-500/20"
                      >
                        Release Assignment
                      </button>

                      <LiveDeliveryMap 
                        partnerId={delivery.partner_id}
                        pickupLat={delivery.pickup_lat}
                        pickupLng={delivery.pickup_lng}
                        dropLat={delivery.drop_lat}
                        dropLng={delivery.drop_lng}
                      />
                    </>
                  )}
                </>
              )}
              {!delivery && (
                <>
                  <p className="text-sm text-slate-500">No delivery partner assigned</p>
                  
                  {order.status === 'ready' ? (
                    <div className="space-y-4">
                      {/* If already open, show confirmed state instead of tabs */}
                      {isOrderOpen ? (
                        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                              <Radio size={14} className="text-emerald-600 animate-pulse" />
                              <span className="text-sm font-semibold text-emerald-700">Open to All Partners</span>
                            </div>
                            <button
                              onClick={() => handleSetVisibility('none')}
                              disabled={visibilityBusy}
                              className="p-1 rounded-md hover:bg-emerald-100 text-emerald-500 hover:text-danger-500 transition-colors"
                              title="Revoke — hide from partners"
                            >
                              {visibilityBusy ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />}
                            </button>
                          </div>
                          <p className="text-xs text-emerald-600">
                            This order is currently visible to all online partners within range.
                            {order.store?.delivery_mode === 'own' && ' (Restricted to this store\'s own network.)'}
                          </p>
                        </div>
                      ) : (
                        <>
                          {/* Tab picker */}
                          <div className="flex gap-2 p-1 bg-slate-100 rounded-lg mt-4">
                            <button
                              onClick={() => setShowPartnerList(false)}
                              className={`flex-1 text-xs font-medium py-2 rounded-md transition-colors ${!showPartnerList ? 'bg-white shadow text-brand-600' : 'text-slate-500 hover:text-slate-700'}`}
                            >
                              Open to All
                            </button>
                            <button
                              onClick={() => setShowPartnerList(true)}
                              className={`flex-1 text-xs font-medium py-2 rounded-md transition-colors ${showPartnerList ? 'bg-white shadow text-brand-600' : 'text-slate-500 hover:text-slate-700'}`}
                            >
                              Assign Specific
                            </button>
                          </div>

                          {!showPartnerList ? (
                            <div className="p-3 bg-brand-50 border border-brand-100 rounded-lg text-center space-y-3">
                              <p className="text-sm font-medium text-brand-700">Open to all nearby partners</p>
                              <p className="text-xs text-brand-600">
                                Visible to all online partners in range
                                {order.store?.delivery_mode === 'own' && ' (own network only)'}
                              </p>
                              <button
                                onClick={() => handleSetVisibility('open')}
                                disabled={visibilityBusy}
                                className="btn-primary btn-sm w-full"
                              >
                                {visibilityBusy ? (
                                  <span className="flex items-center justify-center gap-2">
                                    <Loader2 size={14} className="animate-spin" /> Opening…
                                  </span>
                                ) : (
                                  'Confirm — Open to All'
                                )}
                              </button>
                            </div>
                          ) : (
                            <div className="border-t border-slate-100 pt-4">
                              <p className="text-xs font-semibold text-slate-700 mb-3">
                                {order.store?.fulfillment_mode === 'self_fulfilled' && order.store?.delivery_mode === 'own' 
                                  ? "Showing this store's own delivery partners" 
                                  : "Available Partners Online"}
                              </p>
                          
                          {availablePartners.length > 0 ? (
                            <div className="space-y-2 max-h-60 overflow-y-auto pr-2">
                            {availablePartners.map(p => (
                              <div key={p.id} className={`p-3 bg-slate-50 rounded-lg border border-slate-200 ${p.location_sharing_active === false ? 'opacity-60' : ''}`}>
                                <div className="flex justify-between items-start mb-2">
                                  <div>
                                    <p className="text-sm font-medium text-slate-800">{p.name}</p>
                                    <p className="text-xs text-slate-500">{p.phone}</p>
                                  </div>
                                  <div className="flex flex-col items-end">
                                    <div className="flex items-center gap-1.5">
                                      <div className={`w-2 h-2 rounded-full ${p.location_sharing_active ? 'bg-success-500' : 'bg-slate-400'}`} />
                                      <span className="text-xs font-medium text-slate-600">
                                        {p.location_sharing_active ? (p.distance_km != null ? `${p.distance_km.toFixed(1)} km away` : 'Distance unknown') : 'Offline'}
                                      </span>
                                    </div>
                                    {p.location_sharing_active && p.location_updated_at && (
                                      <span className="text-[10px] text-slate-400 mt-0.5">
                                        Updated {formatDistanceToNow(new Date(p.location_updated_at), { addSuffix: true })}
                                      </span>
                                    )}
                                  </div>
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
                          ) : (
                            <div className="p-3 bg-warning-500/10 border border-warning-500/20 rounded-lg">
                              <p className="text-xs text-warning-700 font-medium text-center">No verified delivery partners online right now.</p>
                            </div>
                          )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">No delivery partner assigned</p>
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
