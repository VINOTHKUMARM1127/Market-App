import { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import supabase, { liveChannel } from '../../lib/supabase';
import { StatusBadge, SectionBadge } from '../../components/shared/StatusBadge';
import Pagination from '../../components/ui/Pagination';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import { ShoppingCart, Search, Filter, Eye, ArrowRight, Radio, UserCheck, X, Loader2 } from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';

export default function OrderList() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const pageSize = 20;

  // Filters
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [sections, setSections] = useState([]);
  const [stores, setStores] = useState([]);
  const [actionRequiredOnly, setActionRequiredOnly] = useState(false);

  // Delivery popover state
  const [popoverOrderId, setPopoverOrderId] = useState(null);
  const [popoverPartners, setPopoverPartners] = useState([]);
  const [popoverLoading, setPopoverLoading] = useState(false);
  const [rpcBusy, setRpcBusy] = useState(null); // orderId while an RPC is in flight
  const popoverRef = useRef(null);

  useEffect(() => {
    supabase.from('sections').select('id, name').then(({ data }) => setSections(data || []));
    supabase.from('stores').select('id, name').eq('status', 'approved').neq('is_admin_store', true).then(({ data }) => setStores(data || []));
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [page, statusFilter, sourceFilter, sectionFilter, storeFilter]);

  // ── Realtime subscription for live updates ──────────────────────
  useEffect(() => {
    let debounceTimer = null;
    const debouncedRefetch = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => fetchOrders(), 400);
    };

    const channel = liveChannel('orderlist-live')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders' },
        debouncedRefetch
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'delivery_assignments' },
        debouncedRefetch
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'delivery_assignments' },
        debouncedRefetch
      )
      .subscribe();

    return () => {
      clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [page, statusFilter, sourceFilter, sectionFilter, storeFilter]);

  // Close popover on click outside
  useEffect(() => {
    function handleClick(e) {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setPopoverOrderId(null);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  async function fetchOrders() {
    setLoading(true);
    try {
      // Always join delivery_assignments to get assignment data for the Delivery column
      let query = supabase
        .from('orders')
        .select(`
          *,
          customer:users!orders_customer_id_fkey(name, phone),
          section:sections(name),
          store:stores(name, fulfillment_mode, is_admin_store),
          delivery_assignments!left(id, status, partner:delivery_partners(name, phone)),
          payments(status, method)
        `, { count: 'exact' })
        .order('created_at', { ascending: false });

      if (statusFilter === 'ready_needs_driver') {
        query = query.eq('status', 'ready').is('delivery_assignments.id', null);
      } else if (statusFilter === 'awaiting_payment') {
        query = query.eq('status', 'pending').eq('payment_method', 'razorpay');
      } else if (statusFilter) {
        query = query.eq('status', statusFilter);
      }
      
      if (sourceFilter) query = query.eq('order_source', sourceFilter);
      if (sectionFilter) query = query.eq('section_id', sectionFilter);
      if (storeFilter) query = query.eq('store_id', storeFilter);

      if (actionRequiredOnly) {
        query = query.eq('status', 'confirmed').or('order_source.eq.owner_stock,order_source.eq.partner_commission');
      }

      const from = (page - 1) * pageSize;
      query = query.range(from, from + pageSize - 1);

      const { data, error, count } = await query;
      if (error) throw error;

      setOrders(data || []);
      setTotalCount(count || 0);
    } catch (err) {
      console.error('Failed to fetch orders:', err);
    } finally {
      setLoading(false);
    }
  }

  // Determine the fulfilling party display
  function getFulfillingParty(order) {
    if (order.store?.is_admin_store) return 'Owner Stock';
    if (order.order_source === 'partner_commission') return 'Owner Stock';
    if (order.order_source === 'partner_self') return order.store?.name || 'Partner Store';
    return order.store?.name || 'Store';
  }

  function getAttributedStore(order) {
    if (order.store?.is_admin_store) return '—';
    return order.store?.name || order.store_id.slice(0, 8);
  }

  async function advanceOrderStatus(orderId, currentStatus) {
    const nextStatus = currentStatus === 'pending' ? 'confirmed' : currentStatus === 'confirmed' ? 'processing' : 'ready';
    if (!confirm(`Advance this order to ${nextStatus}?`)) return;
    try {
      const { error } = await supabase.rpc('admin_update_order_status', {
        p_order_id: orderId,
        p_new_status: nextStatus
      });
      if (error) throw error;
      fetchOrders();
    } catch (err) {
      console.error('Failed to advance order:', err);
      alert('Error: ' + err.message);
    }
  }

  // ── Delivery column helpers ────────────────────────────────────
  function getActiveAssignment(order) {
    if (!order.delivery_assignments) return null;
    return order.delivery_assignments.find(a => a.status !== 'cancelled' && a.id != null) || null;
  }

  async function handleSetVisibility(orderId, mode) {
    setRpcBusy(orderId);
    try {
      const { error } = await supabase.rpc('admin_set_order_driver_visibility', {
        p_order_id: orderId,
        p_mode: mode
      });
      if (error) throw error;
      fetchOrders();
    } catch (err) {
      console.error('Failed to set visibility:', err);
      alert('Error: ' + err.message);
    } finally {
      setRpcBusy(null);
    }
  }

  async function handleOpenSpecificPopover(orderId) {
    setPopoverOrderId(orderId);
    setPopoverLoading(true);
    try {
      const { data, error } = await supabase.rpc('available_delivery_partners', { p_order_id: orderId });
      if (error) throw error;
      setPopoverPartners(data || []);
    } catch (err) {
      console.error('Failed to fetch partners:', err);
      setPopoverPartners([]);
    } finally {
      setPopoverLoading(false);
    }
  }

  async function handleAssignPartner(orderId, partnerId) {
    if (!confirm('Assign this order to the selected delivery partner?')) return;
    setRpcBusy(orderId);
    try {
      const { error } = await supabase.rpc('assign_delivery_partner', {
        p_order_id: orderId,
        p_partner_id: partnerId
      });
      if (error) throw error;
      setPopoverOrderId(null);
      fetchOrders();
    } catch (err) {
      console.error('Failed to assign partner:', err);
      alert('Error: ' + err.message);
    } finally {
      setRpcBusy(null);
    }
  }

  // ── Render the delivery cell for a given order ─────────────────
  function renderDeliveryCell(order) {
    if (order.status !== 'ready') return <span className="text-slate-400">—</span>;

    const activeAssignment = getActiveAssignment(order);
    if (activeAssignment) {
      // Shouldn't normally happen for status=ready, but be safe
      return (
        <span className="text-xs text-slate-600">
          {activeAssignment.partner?.name || 'Assigned'}
        </span>
      );
    }

    const busy = rpcBusy === order.id;

    if (order.driver_visibility === 'open') {
      return (
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">
            <Radio size={10} className="animate-pulse" />
            Open
          </span>
          <button
            onClick={() => handleSetVisibility(order.id, 'none')}
            disabled={busy}
            className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-danger-500 transition-colors"
            title="Revoke — hide from partners"
          >
            <X size={13} />
          </button>
        </div>
      );
    }

    // driver_visibility === 'none' (default)
    return (
      <div className="relative flex items-center gap-1">
        <button
          onClick={() => {
            if (confirm('Open this order to all nearby delivery partners?')) {
              handleSetVisibility(order.id, 'open');
            }
          }}
          disabled={busy}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-brand-50 text-brand-600 border border-brand-200 hover:bg-brand-100 transition-colors disabled:opacity-50"
          title="Broadcast to all nearby partners"
        >
          {busy ? <Loader2 size={11} className="animate-spin" /> : <Radio size={11} />}
          All
        </button>
        <button
          onClick={() => handleOpenSpecificPopover(order.id)}
          disabled={busy}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100 transition-colors disabled:opacity-50"
          title="Assign a specific partner"
        >
          <UserCheck size={11} />
          Specific
        </button>

        {/* Inline partner popover */}
        {popoverOrderId === order.id && (
          <div
            ref={popoverRef}
            className="absolute top-full left-0 mt-1 z-50 w-72 bg-white rounded-xl shadow-xl border border-slate-200 p-3 animate-fade-in"
          >
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-700">Select Partner</p>
              <button onClick={() => setPopoverOrderId(null)} className="text-slate-400 hover:text-slate-600">
                <X size={14} />
              </button>
            </div>
            {popoverLoading ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 size={18} className="animate-spin text-brand-500" />
              </div>
            ) : popoverPartners.length === 0 ? (
              <p className="text-xs text-warning-600 text-center py-4">No partners available</p>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {popoverPartners.map(p => (
                  <button
                    key={p.id}
                    onClick={() => handleAssignPartner(order.id, p.id)}
                    disabled={rpcBusy === order.id}
                    className="w-full text-left p-2 rounded-lg hover:bg-brand-50 border border-transparent hover:border-brand-200 transition-all group"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="text-sm font-medium text-slate-800 group-hover:text-brand-700">{p.name}</p>
                        <p className="text-[11px] text-slate-500">{p.phone}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <div className={`w-1.5 h-1.5 rounded-full ${p.location_sharing_active ? 'bg-success-500' : 'bg-slate-400'}`} />
                        <span className="text-[10px] text-slate-500">
                          {p.location_sharing_active
                            ? (p.distance_km != null ? `${p.distance_km.toFixed(1)} km` : '—')
                            : 'Offline'}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Orders</h1>
          <p className="text-sm text-slate-500 mt-1">{totalCount} total orders</p>
        </div>
      </div>

      {/* Filters */}
      <div className="glass-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Search orders..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="input pl-9"
            />
          </div>
          <button
            onClick={() => {
              setActionRequiredOnly(!actionRequiredOnly);
              if (!actionRequiredOnly) {
                setStatusFilter('');
                setSourceFilter('');
              }
              setPage(1);
            }}
            className={`btn-sm ${actionRequiredOnly ? 'bg-brand-500 text-white shadow-md' : 'btn-secondary text-brand-600 border-brand-200 bg-brand-50 hover:bg-brand-100'}`}
          >
            {actionRequiredOnly && <Filter size={14} className="mr-1 inline" />}
            Action Required
          </button>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setActionRequiredOnly(false); setPage(1); }}
            className="select min-w-[150px]"
          >
            <option value="">All Statuses</option>
            <option value="awaiting_payment">Awaiting Payment</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="processing">Processing</option>
            <option value="ready">Ready (All)</option>
            <option value="ready_needs_driver">Ready - Needs Driver</option>
            <option value="out_for_delivery">Out for Delivery</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select
            value={sourceFilter}
            onChange={(e) => { setSourceFilter(e.target.value); setActionRequiredOnly(false); setPage(1); }}
            className="select min-w-[160px]"
          >
            <option value="">All Sources</option>
            <option value="owner_stock">Owner Stock</option>
            <option value="partner_self">Partner Self</option>
            <option value="partner_commission">Partner Commission</option>
          </select>
          <select
            value={sectionFilter}
            onChange={(e) => { setSectionFilter(e.target.value); setPage(1); }}
            className="select min-w-[140px]"
          >
            <option value="">All Sections</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select
            value={storeFilter}
            onChange={(e) => { setStoreFilter(e.target.value); setPage(1); }}
            className="select min-w-[140px]"
          >
            <option value="">All Stores</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="glass-card overflow-hidden">
        {loading ? (
          <SkeletonTable columns={12} rows={5} />
        ) : orders.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title="No orders found"
            description="Orders will appear here once customers start placing them."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Order ID</th>
                    <th>Customer</th>
                    <th>Section</th>
                    <th>Source</th>
                    <th>Fulfilling Party</th>
                    <th>Attributed Store</th>
                    <th>Status</th>
                    <th>Delivery</th>
                    <th>Payment</th>
                    <th>Total</th>
                    <th>Date</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => {
                    const isActionRequired = (order.status === 'pending' || order.status === 'confirmed') && (order.order_source === 'owner_stock' || order.order_source === 'partner_commission');
                    
                    return (
                    <tr key={order.id} className={isActionRequired ? "bg-brand-50/50" : ""}>
                      <td>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-brand-400">
                            {order.id.slice(0, 8)}
                          </span>
                          {isActionRequired && (
                            <div className="w-2 h-2 rounded-full bg-brand-500 animate-pulse" title="Action Required" />
                          )}
                        </div>
                      </td>
                      <td>
                        <div>
                          <p className="text-sm text-slate-700">{order.customer?.name || '—'}</p>
                          <p className="text-xs text-slate-500">{order.customer?.phone}</p>
                        </div>
                      </td>
                      <td>
                        {order.section?.name && <SectionBadge section={order.section.name} />}
                      </td>
                      <td><StatusBadge status={order.order_source} /></td>
                      <td>
                        <span className="text-sm text-slate-700">{getFulfillingParty(order)}</span>
                      </td>
                      <td>
                        <span className="text-sm text-slate-500">{getAttributedStore(order)}</span>
                      </td>
                      <td><StatusBadge status={order.status} /></td>
                      <td>{renderDeliveryCell(order)}</td>
                      <td>
                        {order.payment_method === 'cod' ? (
                          <StatusBadge status="cod" />
                        ) : order.payment_method === 'razorpay' && order.status === 'pending' ? (
                          <StatusBadge status="awaiting_payment" />
                        ) : order.payment_method === 'razorpay' && order.payments?.[0]?.status === 'captured' ? (
                          <StatusBadge status="paid" />
                        ) : order.payment_method === 'razorpay' && order.payments?.[0]?.status === 'failed' ? (
                          <StatusBadge status="failed" />
                        ) : (
                          <span className="text-xs text-slate-500 uppercase">{order.payment_method || '—'}</span>
                        )}
                      </td>
                      <td className="font-medium text-slate-700">
                        ₹{parseFloat(order.total).toLocaleString('en-IN')}
                      </td>
                      <td className="text-xs text-slate-500">
                        {format(new Date(order.created_at), 'dd MMM yyyy')}
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-2">
                          {isActionRequired && (order.status === 'pending' || order.status === 'confirmed' || order.status === 'processing') && (
                            <button
                              onClick={() => advanceOrderStatus(order.id, order.status)}
                              className="btn-ghost btn-sm text-brand-600 p-1"
                              title="Advance Status"
                            >
                              <ArrowRight size={16} />
                            </button>
                          )}
                          <Link
                            to={`/orders/${order.id}`}
                            className="btn-ghost btn-sm p-1"
                          >
                            <Eye size={16} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )})}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3">
              <Pagination
                currentPage={page}
                totalPages={Math.ceil(totalCount / pageSize)}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
