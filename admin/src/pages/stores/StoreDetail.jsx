import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { StatusBadge, SectionBadge } from '../../components/shared/StatusBadge';
import { SkeletonDetailPage } from '../../components/ui/States';
import Modal from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import ZonePickerMap from '../../components/geography/ZonePickerMap';
import DeliveryNetworkCard from '../../components/stores/DeliveryNetworkCard';
import {
  ArrowLeft, Store, Clock, Package, ShoppingCart,
  DollarSign, AlertTriangle, CheckCircle2, XCircle,
  Plus, Search, Pencil, Trash2, Loader2, MapPin, Save
} from 'lucide-react';
import { format } from 'date-fns';

export default function StoreDetail() {
  const { id } = useParams();
  const toast = useToast();
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('profile');
  const [workingHours, setWorkingHours] = useState([]);
  const [storeProducts, setStoreProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [needsDriverCount, setNeedsDriverCount] = useState(0);
  const [agreement, setAgreement] = useState(null);
  const [commissionHistory, setCommissionHistory] = useState([]);
  const [showModeModal, setShowModeModal] = useState(false);

  // Location editing state
  const [locationCenter, setLocationCenter] = useState(null);
  const [savingLocation, setSavingLocation] = useState(false);

  // Commission editing state
  const [showCommissionModal, setShowCommissionModal] = useState(false);
  const [submittingCommission, setSubmittingCommission] = useState(false);
  const [commissionForm, setCommissionForm] = useState({
    rate: '',
    structure: 'percentage',
    effective_from: format(new Date(), 'yyyy-MM-dd')
  });

  // Catalog management state (Prompt 6b)
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogResults, setCatalogResults] = useState([]);
  const [catalogSearching, setCatalogSearching] = useState(false);
  const [addingProductId, setAddingProductId] = useState(null);
  const [addPrice, setAddPrice] = useState('');
  const [selectedCatalogProduct, setSelectedCatalogProduct] = useState(null);
  const [editingPrice, setEditingPrice] = useState(null);
  const [editPriceValue, setEditPriceValue] = useState('');
  const [addMrp, setAddMrp] = useState('');
  const [editingMrp, setEditingMrp] = useState(null);
  const [editMrpValue, setEditMrpValue] = useState('');

  useEffect(() => { fetchStore(); }, [id]);

  async function fetchStore() {
    setLoading(true);
    try {
      const [storeRes, hoursRes, productsRes, ordersRes, agreementRes, needsDriverRes] = await Promise.all([
        supabase.from('stores').select('*, section:sections(name, theme_color), owner:users(email)').eq('id', id).single(),
        supabase.from('store_working_hours').select('*').eq('store_id', id).order('day_of_week'),
        supabase.from('store_products').select('*, product:products(name, unit)').eq('store_id', id),
        supabase.from('orders').select('id, status, total, created_at, order_source').eq('store_id', id).order('created_at', { ascending: false }).limit(20),
        supabase.from('commission_agreements').select('*').eq('store_id', id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('orders').select('id, delivery_assignments!left(id)', { count: 'exact', head: true }).eq('store_id', id).eq('status', 'ready').is('delivery_assignments.id', null),
      ]);

      setStore(storeRes.data);
      // Initialize location center from store data
      if (storeRes.data?.lat && storeRes.data?.lng) {
        setLocationCenter([storeRes.data.lat, storeRes.data.lng]);
      } else {
        setLocationCenter(null);
      }
      setWorkingHours(hoursRes.data || []);
      setStoreProducts(productsRes.data || []);
      setOrders(ordersRes.data || []);
      setNeedsDriverCount(needsDriverRes.count || 0);
      setAgreement(agreementRes.data);

      if (agreementRes.data) {
        const { data: history } = await supabase
          .from('commission_history')
          .select('*, changer:users!commission_history_changed_by_fkey(name)')
          .eq('agreement_id', agreementRes.data.id)
          .order('created_at', { ascending: false });
        setCommissionHistory(history || []);
      }
    } catch (err) {
      console.error('Failed to fetch store:', err);
    } finally {
      setLoading(false);
    }
  }

  async function toggleFulfillmentMode() {
    if (!store) return;
    const newMode = store.fulfillment_mode === 'self_fulfilled' ? 'commission_only' : 'self_fulfilled';
    try {
      const { error } = await supabase.from('stores').update({ fulfillment_mode: newMode }).eq('id', store.id);
      if (error) throw error;
      setStore({ ...store, fulfillment_mode: newMode });
      setShowModeModal(false);
      toast.success(`Fulfillment mode changed to ${newMode.replace('_', ' ')}.`);
    } catch (err) {
      toast.error(err.message || 'Failed to toggle fulfillment mode.');
    }
  }

  async function saveStoreLocation() {
    if (!locationCenter || !locationCenter[0] || !locationCenter[1]) {
      toast.error('Please select a location on the map first.');
      return;
    }
    setSavingLocation(true);
    try {
      const { error } = await supabase
        .from('stores')
        .update({ lat: locationCenter[0], lng: locationCenter[1] })
        .eq('id', store.id);
      if (error) throw error;
      setStore({ ...store, lat: locationCenter[0], lng: locationCenter[1] });
      toast.success('Store pickup location saved successfully.');
    } catch (err) {
      toast.error(err.message || 'Failed to save location.');
    } finally {
      setSavingLocation(false);
    }
  }

  async function handleCreateAgreement() {
    if (!commissionForm.rate || !commissionForm.effective_from) {
      toast.error('Please fill in all required fields.');
      return;
    }
    
    setSubmittingCommission(true);
    try {
      const { error } = await supabase.rpc('create_commission_agreement', {
        p_store_id: id,
        p_rate: parseFloat(commissionForm.rate),
        p_structure: commissionForm.structure,
        p_effective_from: commissionForm.effective_from
      });

      if (error) throw error;
      
      toast.success('Commission agreement created successfully.');
      setShowCommissionModal(false);
      fetchStore(); // Refresh store data and agreements
    } catch (err) {
      toast.error(err.message || 'Failed to create agreement.');
    } finally {
      setSubmittingCommission(false);
    }
  }

  // --- Catalog management functions ---

  async function searchCatalogProducts() {
    if (!store?.section_id) return;
    setCatalogSearching(true);
    let query = supabase
      .from('products')
      .select('id, name, unit, images')
      .eq('section_id', store.section_id)
      .eq('is_active', true)
      .order('name')
      .limit(50);

    if (catalogSearch.trim()) {
      query = query.ilike('name', `%${catalogSearch.trim()}%`);
    }

    const { data, error } = await query;
    if (!error) {
      // Filter out products already in this store
      const existingIds = new Set(storeProducts.map(sp => sp.product_id));
      setCatalogResults((data || []).filter(p => !existingIds.has(p.id)));
    }
    setCatalogSearching(false);
  }

  useEffect(() => {
    if (showAddProductModal) {
      searchCatalogProducts();
    }
  }, [showAddProductModal, catalogSearch]);

  function openAddPricePrompt(product) {
    setSelectedCatalogProduct(product);
    setAddPrice('');
    setAddMrp('');
  }

  async function confirmAddProduct() {
    if (!selectedCatalogProduct) return;
    const price = parseFloat(addPrice);
    if (isNaN(price) || price <= 0) {
      toast.error('Please enter a valid price greater than 0.');
      return;
    }
    const mrp = addMrp ? parseFloat(addMrp) : null;
    if (mrp !== null && (isNaN(mrp) || mrp < price)) {
      toast.error(`MRP must be greater than or equal to the price (₹${price}).`);
      return;
    }

    setAddingProductId(selectedCatalogProduct.id);
    try {
      const { error } = await supabase.from('store_products').insert({
        store_id: id,
        product_id: selectedCatalogProduct.id,
        price,
        mrp,
        is_available: true,
      });
      if (error) throw error;
      toast.success(`${selectedCatalogProduct.name} added to catalog.`);
      setSelectedCatalogProduct(null);
      setAddPrice('');
      setAddMrp('');
      // Refresh store products
      const { data } = await supabase.from('store_products').select('*, product:products(name, unit)').eq('store_id', id);
      setStoreProducts(data || []);
      searchCatalogProducts();
    } catch (err) {
      toast.error(err.message || 'Failed to add product.');
    } finally {
      setAddingProductId(null);
    }
  }

  async function toggleProductAvailability(sp) {
    const newAvail = !sp.is_available;
    const { error } = await supabase.from('store_products').update({ is_available: newAvail }).eq('id', sp.id);
    if (error) {
      toast.error(error.message || 'Failed to toggle availability.');
      return;
    }
    setStoreProducts(prev => prev.map(p => p.id === sp.id ? { ...p, is_available: newAvail } : p));
  }

  async function saveEditPrice(sp) {
    const price = parseFloat(editPriceValue);
    if (isNaN(price) || price <= 0) {
      toast.error('Please enter a valid price greater than 0.');
      return;
    }
    const { error } = await supabase.from('store_products').update({ price }).eq('id', sp.id);
    if (error) {
      toast.error(error.message || 'Failed to update price.');
      return;
    }
    toast.success('Price updated.');
    setEditingPrice(null);
    setStoreProducts(prev => prev.map(p => p.id === sp.id ? { ...p, price } : p));
  }

  async function saveEditMrp(sp) {
    const mrp = editMrpValue ? parseFloat(editMrpValue) : null;
    if (mrp !== null && (isNaN(mrp) || mrp < sp.price)) {
      toast.error(`MRP must be greater than or equal to the price (₹${sp.price}).`);
      return;
    }
    const { error } = await supabase.from('store_products').update({ mrp }).eq('id', sp.id);
    if (error) {
      toast.error(error.message || 'Failed to update MRP.');
      return;
    }
    toast.success('MRP updated.');
    setEditingMrp(null);
    setStoreProducts(prev => prev.map(p => p.id === sp.id ? { ...p, mrp } : p));
  }

  async function removeProduct(sp) {
    if (!confirm(`Remove ${sp.product?.name} from this store's catalog?`)) return;
    const { error } = await supabase.from('store_products').delete().eq('id', sp.id);
    if (error) {
      toast.error(error.message || 'Failed to remove product.');
      return;
    }
    toast.success('Product removed from catalog.');
    setStoreProducts(prev => prev.filter(p => p.id !== sp.id));
  }

  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const allTabs = [
    { key: 'profile', label: 'Profile', icon: Store },
    { key: 'hours', label: 'Working Hours', icon: Clock },
    { key: 'catalog', label: 'Catalog', icon: Package },
    { key: 'orders', label: 'Orders', icon: ShoppingCart },
    { key: 'commission', label: 'Commission', icon: DollarSign },
  ];
  const tabs = store?.is_admin_store ? allTabs.filter(t => t.key === 'profile') : allTabs;

  if (loading) return <SkeletonDetailPage />;
  if (!store) return <div className="text-center text-slate-500 py-16">Store not found</div>;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link to={store.is_admin_store ? "/settings" : "/stores"} className="btn-ghost btn-sm"><ArrowLeft size={16} /></Link>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-slate-800">{store.name}</h1>
            <StatusBadge status={store.status} />
            {!store.is_admin_store && <StatusBadge status={store.fulfillment_mode} />}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            {store.is_admin_store ? 'Default pickup point for owner-stock orders' : `${store.section?.name} • ${store.address || 'No address'}`}
          </p>
        </div>
      </div>

      {/* Header Warning for missing location */}
      {store.fulfillment_mode === 'self_fulfilled' && store.status === 'approved' && (!store.lat || !store.lng) && (
        <div className="p-4 rounded-xl bg-danger-500/10 border border-danger-500/20 flex items-start gap-3">
          <AlertTriangle size={20} className="text-danger-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-danger-700">Missing Pickup Location</p>
            <p className="text-sm text-danger-600 mt-1">
              This approved self-fulfilled store is missing a pickup location. Delivery partners will not receive accurate distance calculations for its orders. Please set the location immediately.
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 pb-0">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.key
                ? 'text-brand-400 border-brand-400'
                : 'text-slate-500 border-transparent hover:text-slate-700'
            }`}
          >
            <tab.icon size={16} />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="glass-card p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-700">Store Information</h3>
            <div className="grid grid-cols-2 gap-4">
              <div><p className="text-xs text-slate-500">Name</p><p className="text-sm text-slate-700">{store.name}</p></div>
              <div><p className="text-xs text-slate-500">Section</p>{store.section?.name && <SectionBadge section={store.section.name} />}</div>
              <div><p className="text-xs text-slate-500">Address</p><p className="text-sm text-slate-700">{store.address || '—'}</p></div>
              <div><p className="text-xs text-slate-500">Client Owned</p><p className="text-sm text-slate-700">{store.is_client_owned ? 'Yes' : 'No'}</p></div>
            </div>
          </div>
          {!store.is_admin_store && (
            <div className="glass-card p-6 space-y-4">
              <h3 className="text-sm font-semibold text-slate-700">Owner Details</h3>
              <div className="space-y-3">
                <div><p className="text-xs text-slate-500">Name</p><p className="text-sm text-slate-700">{store.owner_name || '—'}</p></div>
                <div><p className="text-xs text-slate-500">Phone</p><p className="text-sm text-slate-700">{store.owner_phone || '—'}</p></div>
                <div><p className="text-xs text-slate-500">Email</p><p className="text-sm text-slate-700">{store.owner_email || store.owner?.email || '—'}</p></div>
              </div>
            </div>
          )}

          {/* Pickup Location — editable map picker */}
          <div className="glass-card p-6 space-y-4 lg:col-span-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin size={16} className="text-slate-400" />
                <h3 className="text-sm font-semibold text-slate-700">Pickup Location</h3>
              </div>
              <button
                onClick={saveStoreLocation}
                disabled={savingLocation}
                className="btn-primary btn-sm"
              >
                {savingLocation ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span className="ml-1">{savingLocation ? 'Saving…' : 'Save Location'}</span>
              </button>
            </div>

            {/* Warning banner when location is not set */}
            {!store.lat && !store.lng && (
              <div className="p-3 rounded-xl bg-warning-500/10 border border-warning-500/20 flex items-start gap-3">
                <AlertTriangle size={18} className="text-warning-400 shrink-0 mt-0.5" />
                <p className="text-sm text-warning-300">
                  <span className="font-semibold">No pickup location set</span> — delivery partners will not be matched correctly until this is set.
                </p>
              </div>
            )}

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
              <ZonePickerMap
                center={locationCenter}
                radiusKm={0}
                onChange={({ lat, lng }) => setLocationCenter([lat, lng])}
              />
            </div>

            {/* Resolved coordinates display */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-slate-500">Latitude</p>
                <p className="text-sm font-mono text-slate-600">{locationCenter?.[0]?.toFixed(6) || store.lat || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Longitude</p>
                <p className="text-sm font-mono text-slate-600">{locationCenter?.[1]?.toFixed(6) || store.lng || '—'}</p>
              </div>
            </div>
          </div>

          {/* Fulfillment mode toggle — rule 4.2 */}
          {!store.is_admin_store && (
            <div className="glass-card p-6 lg:col-span-2">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-700">Fulfillment Mode</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {store.fulfillment_mode === 'self_fulfilled'
                      ? 'Store handles its own pick/pack and delivery. Changing to commission_only will remove their order actions.'
                      : 'Platform fulfills orders attributed to this store. The store acts as a commission ledger only.'
                    }
                  </p>
                </div>
                <button onClick={() => setShowModeModal(true)} className="btn-secondary">
                  Change Mode
                </button>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <StatusBadge status={store.fulfillment_mode} />
              </div>
            </div>
          )}

          {/* General vs Own Delivery Partners toggle + own-network roster */}
          <DeliveryNetworkCard
            store={store}
            onModeChange={(newMode) => setStore({ ...store, delivery_mode: newMode })}
          />
        </div>
      )}

      {activeTab === 'hours' && (
        <div className="glass-card p-6">
          <h3 className="text-sm font-semibold text-slate-700 mb-4">Weekly Schedule</h3>
          <div className="space-y-2">
            {DAYS.map((day, i) => {
              const hours = workingHours.find((h) => h.day_of_week === i);
              return (
                <div key={i} className="flex items-center justify-between p-3 rounded-xl bg-white/[0.02]">
                  <span className="text-sm text-slate-700 w-28">{day}</span>
                  {hours?.is_closed ? (
                    <span className="badge badge-danger">Closed</span>
                  ) : hours ? (
                    <span className="text-sm text-slate-600">{hours.open_time} – {hours.close_time}</span>
                  ) : (
                    <span className="text-sm text-slate-500">Not set</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'catalog' && (
        <div className="glass-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-700">Store Catalog ({storeProducts.length} products)</h3>
            <button onClick={() => { setShowAddProductModal(true); setCatalogSearch(''); setSelectedCatalogProduct(null); }} className="btn-primary btn-sm">
              <Plus size={14} /> Add Product
            </button>
          </div>
          {storeProducts.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">No products added yet. Click "Add Product" to start building this store's catalog.</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr><th>Product</th><th>Unit</th><th>Price</th><th>MRP</th><th>Available</th><th></th></tr>
              </thead>
              <tbody>
                {storeProducts.map((sp) => (
                  <tr key={sp.id}>
                    <td className="text-sm text-slate-700">{sp.product?.name}</td>
                    <td className="text-sm text-slate-500">{sp.product?.unit || '—'}</td>
                    <td>
                      {editingPrice === sp.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            className="input py-1 px-2 w-24"
                            type="number"
                            step="0.01"
                            value={editPriceValue}
                            onChange={(e) => setEditPriceValue(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') saveEditPrice(sp); if (e.key === 'Escape') setEditingPrice(null); }}
                            autoFocus
                          />
                          <button onClick={() => saveEditPrice(sp)} className="btn-primary btn-sm py-1 px-2">Save</button>
                          <button onClick={() => setEditingPrice(null)} className="btn-ghost btn-sm py-1 px-2">✕</button>
                        </div>
                      ) : (
                        <button
                          onClick={() => { setEditingPrice(sp.id); setEditPriceValue(sp.price); }}
                          className="text-sm font-medium text-slate-700 hover:text-brand-400 hover:underline cursor-pointer"
                          title="Click to edit price"
                        >
                          ₹{parseFloat(sp.price).toLocaleString('en-IN')}
                        </button>
                      )}
                    </td>
                    <td>
                      {editingMrp === sp.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            className="input py-1 px-2 w-24"
                            type="number"
                            step="0.01"
                            value={editMrpValue}
                            onChange={(e) => setEditMrpValue(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') saveEditMrp(sp); if (e.key === 'Escape') setEditingMrp(null); }}
                            autoFocus
                          />
                          <button onClick={() => saveEditMrp(sp)} className="btn-primary btn-sm py-1 px-2">Save</button>
                          <button onClick={() => setEditingMrp(null)} className="btn-ghost btn-sm py-1 px-2">✕</button>
                        </div>
                      ) : (
                        <button
                          onClick={() => { setEditingMrp(sp.id); setEditMrpValue(sp.mrp || ''); }}
                          className="text-sm font-medium text-slate-700 hover:text-brand-400 hover:underline cursor-pointer"
                          title="Click to edit MRP"
                        >
                          {sp.mrp ? `₹${parseFloat(sp.mrp).toLocaleString('en-IN')}` : '—'}
                        </button>
                      )}
                    </td>
                    <td>
                      <button onClick={() => toggleProductAvailability(sp)} className="btn-ghost btn-sm p-1">
                        {sp.is_available ? <span className="badge badge-success">Yes</span> : <span className="badge badge-danger">No</span>}
                      </button>
                    </td>
                    <td>
                      <button onClick={() => removeProduct(sp)} className="btn-ghost btn-sm text-danger-400" title="Remove from catalog">
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'orders' && (
        <div className="glass-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-700">Recent Orders</h3>
            {needsDriverCount > 0 && (
              <span className="badge badge-warning flex items-center gap-1 cursor-help" title="These orders are ready but have no delivery partner assigned yet">
                <AlertTriangle size={12} />
                {needsDriverCount} Ready — Needs Driver
              </span>
            )}
          </div>
          {orders.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">No orders yet</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr><th>Order ID</th><th>Source</th><th>Status</th><th>Total</th><th>Date</th></tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td><Link to={`/orders/${o.id}`} className="font-mono text-xs text-brand-400 hover:underline">{o.id.slice(0, 8)}</Link></td>
                    <td><StatusBadge status={o.order_source} /></td>
                    <td><StatusBadge status={o.status} /></td>
                    <td className="text-sm font-medium text-slate-700">₹{parseFloat(o.total).toLocaleString('en-IN')}</td>
                    <td className="text-xs text-slate-500">{format(new Date(o.created_at), 'dd MMM yyyy')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'commission' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-700">Commission Configuration</h3>
            <button
              onClick={() => {
                setCommissionForm({
                  rate: '',
                  structure: 'percentage',
                  effective_from: format(new Date(), 'yyyy-MM-dd')
                });
                setShowCommissionModal(true);
              }}
              className="btn-primary btn-sm"
            >
              <Plus size={14} /> New Agreement
            </button>
          </div>
          
          {agreement ? (
            <div className="glass-card p-6">
              <h3 className="text-sm font-semibold text-slate-700 mb-4">Current Agreement</h3>
              <div className="grid grid-cols-3 gap-4">
                <div><p className="text-xs text-slate-500">Rate</p><p className="text-lg font-bold text-slate-800">{agreement.structure === 'percentage' ? `${agreement.rate}%` : `₹${agreement.rate}`}</p></div>
                <div><p className="text-xs text-slate-500">Structure</p><StatusBadge status={agreement.structure === 'percentage' ? 'percentage' : 'flat'} /></div>
                <div><p className="text-xs text-slate-500">Status</p><StatusBadge status={agreement.status} /></div>
              </div>
            </div>
          ) : (
            <div className="glass-card p-6 text-center">
              <p className="text-sm text-slate-500 mb-3">No commission agreement set</p>
              <p className="text-xs text-slate-400">Commissions will not accrue until an agreement is created.</p>
            </div>
          )}
          {commissionHistory.length > 0 && (
            <div className="glass-card p-6">
              <h3 className="text-sm font-semibold text-slate-700 mb-4">Change History</h3>
              <div className="space-y-3">
                {commissionHistory.map((h) => (
                  <div key={h.id} className="p-3 rounded-xl bg-white/[0.02] text-sm">
                    <p className="text-slate-700">
                      Rate: {h.previous_rate}% → {h.new_rate}%
                      {h.previous_status !== h.new_status && ` | Status: ${h.previous_status} → ${h.new_status}`}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">By {h.changer?.name || 'Unknown'} • {format(new Date(h.created_at), 'dd MMM yyyy, HH:mm')}</p>
                    {h.change_reason && <p className="text-xs text-slate-500 mt-1">Reason: {h.change_reason}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Fulfillment Mode Change Modal */}
      <Modal isOpen={showModeModal} onClose={() => setShowModeModal(false)} title="Change Fulfillment Mode">
        <div className="space-y-4">
          {store.fulfillment_mode === 'commission_only' && (!store.lat || !store.lng) ? (
            <>
              <div className="p-4 rounded-xl bg-danger-500/10 border border-danger-500/20 flex items-start gap-3">
                <AlertTriangle size={20} className="text-danger-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm text-danger-700 font-medium">Action Blocked</p>
                  <p className="text-sm text-danger-600 mt-1">
                    This store has no pickup location set. You must set a pickup location on the map before switching to self-fulfilled.
                  </p>
                </div>
              </div>
              <div className="flex justify-end pt-2">
                <button onClick={() => setShowModeModal(false)} className="btn-secondary">Close</button>
              </div>
            </>
          ) : (
            <>
              <div className="p-4 rounded-xl bg-warning-500/10 border border-warning-500/20">
                <div className="flex items-start gap-3">
                  <AlertTriangle size={20} className="text-warning-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm text-warning-300 font-medium">Warning</p>
                    <p className="text-sm text-slate-500 mt-1">
                      {store.fulfillment_mode === 'self_fulfilled'
                        ? 'Changing to Commission Only will remove the store\'s pick/pack actions. They will no longer be able to process orders directly.'
                        : 'Changing to Self Fulfilled will give the store full order processing capabilities.'
                      }
                    </p>
                  </div>
                </div>
              </div>
              <p className="text-sm text-slate-600">
                Current: <StatusBadge status={store.fulfillment_mode} /><br />
                New: <StatusBadge status={store.fulfillment_mode === 'self_fulfilled' ? 'commission_only' : 'self_fulfilled'} />
              </p>
              <div className="flex justify-end gap-3 pt-2">
                <button onClick={() => setShowModeModal(false)} className="btn-secondary">Cancel</button>
                <button onClick={toggleFulfillmentMode} className="btn-danger">Confirm Change</button>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* New Commission Agreement Modal */}
      <Modal isOpen={showCommissionModal} onClose={() => setShowCommissionModal(false)} title="New Commission Agreement">
        <div className="space-y-4">
          <p className="text-sm text-slate-600 mb-2">Creating a new agreement will automatically terminate the currently active one for this store.</p>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="input-label">Commission Rate</label>
              <input
                type="number"
                step="0.01"
                className="input"
                placeholder="e.g. 5"
                value={commissionForm.rate}
                onChange={(e) => setCommissionForm({ ...commissionForm, rate: e.target.value })}
              />
            </div>
            <div>
              <label className="input-label">Structure</label>
              <select
                className="select"
                value={commissionForm.structure}
                onChange={(e) => setCommissionForm({ ...commissionForm, structure: e.target.value })}
              >
                <option value="percentage">Percentage (%)</option>
                <option value="flat">Flat Amount (₹)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="input-label">Effective From</label>
            <input
              type="date"
              className="input"
              value={commissionForm.effective_from}
              onChange={(e) => setCommissionForm({ ...commissionForm, effective_from: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button onClick={() => setShowCommissionModal(false)} className="btn-secondary" disabled={submittingCommission}>
              Cancel
            </button>
            <button onClick={handleCreateAgreement} className="btn-primary" disabled={submittingCommission}>
              {submittingCommission ? <Loader2 size={16} className="animate-spin" /> : 'Create Agreement'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Add Product to Catalog Modal */}
      <Modal isOpen={showAddProductModal} onClose={() => { setShowAddProductModal(false); setSelectedCatalogProduct(null); }} title="Add Product to Catalog" size="lg">
        <div className="space-y-4">
          {/* Search bar */}
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Search master catalog..."
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
            />
          </div>

          {/* Price input for selected product */}
          {selectedCatalogProduct && (
            <div className="p-4 rounded-xl bg-brand-500/5 border border-brand-500/20 space-y-3">
              <p className="text-sm text-slate-700">
                Set price for <span className="font-semibold">{selectedCatalogProduct.name}</span>
                {selectedCatalogProduct.unit && <span className="text-slate-500"> (per {selectedCatalogProduct.unit})</span>}
              </p>
              <div className="flex items-center gap-3">
                <input
                  className="input w-32"
                  type="number"
                  step="0.01"
                  placeholder="₹ Price"
                  value={addPrice}
                  onChange={(e) => setAddPrice(e.target.value)}
                  autoFocus
                />
                <input
                  className="input w-32"
                  type="number"
                  step="0.01"
                  placeholder="₹ MRP (Opt)"
                  value={addMrp}
                  onChange={(e) => setAddMrp(e.target.value)}
                />
                <button
                  onClick={confirmAddProduct}
                  disabled={addingProductId === selectedCatalogProduct.id}
                  className="btn-primary btn-sm"
                >
                  {addingProductId === selectedCatalogProduct.id ? <Loader2 size={14} className="animate-spin" /> : 'Add'}
                </button>
                <button onClick={() => setSelectedCatalogProduct(null)} className="btn-ghost btn-sm">Cancel</button>
              </div>
            </div>
          )}

          {/* Search results */}
          <div className="max-h-[400px] overflow-y-auto space-y-1">
            {catalogSearching ? (
              <div className="flex items-center justify-center py-8"><Loader2 size={20} className="animate-spin text-brand-400" /></div>
            ) : catalogResults.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">
                {catalogSearch ? `No products found matching "${catalogSearch}"` : 'All products from this section are already in the catalog.'}
              </p>
            ) : (
              catalogResults.map((p) => (
                <div key={p.id} className="flex items-center gap-3 p-3 rounded-xl hover:bg-slate-50 transition-colors">
                  {p.images?.[0] ? (
                    <img src={p.images[0]} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-surface-800 flex items-center justify-center shrink-0">
                      <Package size={16} className="text-gray-600" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-700 truncate">{p.name}</p>
                    <p className="text-xs text-slate-500">{p.unit || '—'}</p>
                  </div>
                  <button
                    onClick={() => openAddPricePrompt(p)}
                    disabled={selectedCatalogProduct?.id === p.id}
                    className="btn-primary btn-sm"
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
