import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { StatusBadge, SectionBadge } from '../../components/shared/StatusBadge';
import Pagination from '../../components/ui/Pagination';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import { ShoppingCart, Search, Filter, Eye, ArrowRight } from 'lucide-react';
import { format } from 'date-fns';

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
  const [searchTerm, setSearchTerm] = useState('');
  const [sections, setSections] = useState([]);
  const [actionRequiredOnly, setActionRequiredOnly] = useState(false);

  useEffect(() => {
    supabase.from('sections').select('id, name').then(({ data }) => setSections(data || []));
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [page, statusFilter, sourceFilter, sectionFilter]);

  async function fetchOrders() {
    setLoading(true);
    try {
      let query = supabase
        .from('orders')
        .select(`
          *,
          customer:users!orders_customer_id_fkey(name, phone),
          section:sections(name),
          store:stores(name, fulfillment_mode),
          payments(status, method)
        `, { count: 'exact' })
        .order('created_at', { ascending: false });

      if (statusFilter === 'ready_needs_driver') {
        query = query.eq('status', 'ready').is('delivery_assignments.id', null);
        // We need to alter the select to include delivery_assignments for the filter to work
        query = supabase
          .from('orders')
          .select(`
            *,
            customer:users!orders_customer_id_fkey(name, phone),
            section:sections(name),
            store:stores(name, fulfillment_mode),
            delivery_assignments!left(id),
            payments(status, method)
          `, { count: 'exact' })
          .order('created_at', { ascending: false })
          .eq('status', 'ready')
          .is('delivery_assignments.id', null);
      } else if (statusFilter === 'awaiting_payment') {
        query = query.eq('status', 'pending').eq('payment_method', 'razorpay');
      } else if (statusFilter) {
        query = query.eq('status', statusFilter);
      }
      
      if (sourceFilter) query = query.eq('order_source', sourceFilter);
      if (sectionFilter) query = query.eq('section_id', sectionFilter);

      if (actionRequiredOnly) {
        query = query.eq('status', 'confirmed').or('store_id.is.null,order_source.eq.partner_commission');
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
    if (!order.store_id) return 'Owner Stock';
    if (order.order_source === 'partner_commission') return 'Owner Stock';
    if (order.order_source === 'partner_self') return order.store?.name || 'Partner Store';
    return order.store?.name || 'Store';
  }

  function getAttributedStore(order) {
    if (!order.store_id) return '—';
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
        </div>
      </div>

      {/* Table */}
      <div className="glass-card overflow-hidden">
        {loading ? (
          <SkeletonTable columns={11} rows={5} />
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
                    <th>Payment</th>
                    <th>Total</th>
                    <th>Date</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => {
                    const isActionRequired = (order.status === 'pending' || order.status === 'confirmed') && (!order.store_id || order.order_source === 'partner_commission');
                    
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


