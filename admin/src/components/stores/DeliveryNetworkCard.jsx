import { useState, useEffect, useCallback } from 'react';
import supabase, { liveChannel } from '../../lib/supabase';
import Modal from '../ui/Modal';
import { useToast } from '../ui/Toast';
import { StatusBadge } from '../shared/StatusBadge';
import { Truck, Plus, X, Loader2, Search, AlertTriangle } from 'lucide-react';
import { formatDistanceToNow, differenceInMinutes } from 'date-fns';

// General vs Own Delivery Partners toggle + own-network roster for a store.
// Hidden entirely for the Admin Store, which has no owner and always
// draws from the general pool.
export default function DeliveryNetworkCard({ store, onModeChange }) {
  const toast = useToast();
  const [showModeModal, setShowModeModal] = useState(false);
  const [savingMode, setSavingMode] = useState(false);

  const [roster, setRoster] = useState([]);
  const [rosterLoading, setRosterLoading] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [addingId, setAddingId] = useState(null);
  const [removingId, setRemovingId] = useState(null);

  const isOwn = store.delivery_mode === 'own';

  const fetchRoster = useCallback(async () => {
    if (!isOwn) return;
    setRosterLoading(true);
    const { data, error } = await supabase
      .from('store_delivery_partners')
      .select('id, partner:delivery_partners(id, name, phone, verified, location_sharing_active, location_updated_at)')
      .eq('store_id', store.id);
    if (!error) setRoster(data || []);
    setRosterLoading(false);
  }, [store.id, isOwn]);

  useEffect(() => { 
    fetchRoster(); 
    
    if (isOwn) {
      const interval = setInterval(() => { fetchRoster(); }, 15000);
      const channel = liveChannel(`store-roster-${store.id}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'delivery_partners' },
          () => { fetchRoster(); }
        )
        .subscribe();
      return () => {
        clearInterval(interval);
        supabase.removeChannel(channel);
      };
    }
  }, [fetchRoster, isOwn, store.id]);

  async function toggleDeliveryMode() {
    setSavingMode(true);
    const newMode = isOwn ? 'general' : 'own';
    try {
      const { error } = await supabase.rpc('admin_set_store_delivery_mode', {
        p_store_id: store.id,
        p_mode: newMode,
      });
      if (error) throw error;
      onModeChange(newMode);
      setShowModeModal(false);
      toast.success(`Delivery mode changed to ${newMode === 'own' ? 'Own Delivery Partners' : 'General Delivery Partners'}.`);
    } catch (err) {
      toast.error(err.message || 'Failed to change delivery mode.');
    } finally {
      setSavingMode(false);
    }
  }

  async function runSearch(q) {
    setSearch(q);
    if (!q || q.trim().length < 2) { setSearchResults([]); return; }
    setSearching(true);
    const existingIds = roster.map(r => r.partner?.id).filter(Boolean);
    let query = supabase
      .from('delivery_partners')
      .select('id, name, phone, verified')
      .eq('verified', true)
      .ilike('name', `%${q.trim()}%`)
      .limit(10);
    const { data, error } = await query;
    setSearching(false);
    if (!error) {
      setSearchResults((data || []).filter(p => !existingIds.includes(p.id)));
    }
  }

  async function addPartner(partnerId) {
    setAddingId(partnerId);
    try {
      const { error } = await supabase.rpc('admin_add_own_delivery_partner', {
        p_store_id: store.id,
        p_partner_id: partnerId,
      });
      if (error) throw error;
      setSearch('');
      setSearchResults([]);
      await fetchRoster();
      toast.success('Partner added to own delivery network.');
    } catch (err) {
      toast.error(err.message || 'Failed to add partner.');
    } finally {
      setAddingId(null);
    }
  }

  async function removePartner(partnerId) {
    setRemovingId(partnerId);
    try {
      const { error } = await supabase.rpc('admin_remove_own_delivery_partner', {
        p_store_id: store.id,
        p_partner_id: partnerId,
      });
      if (error) throw error;
      await fetchRoster();
      toast.success('Partner removed from own delivery network.');
    } catch (err) {
      toast.error(err.message || 'Failed to remove partner.');
    } finally {
      setRemovingId(null);
    }
  }

  if (store.is_admin_store) return null;

  return (
    <div className="glass-card p-6 lg:col-span-2">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-700">Delivery Network</h3>
          <p className="text-xs text-slate-500 mt-1">
            {isOwn
              ? 'Only delivery partners in this store\u2019s own roster can see and accept its orders.'
              : 'Orders are broadcast to all eligible nearby delivery partners on the platform; first to accept wins.'
            }
          </p>
        </div>
        <button onClick={() => setShowModeModal(true)} className="btn-secondary">
          Change Mode
        </button>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <StatusBadge status={store.delivery_mode || 'general'} />
      </div>

      {isOwn && (
        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Own Delivery Partners</h4>
            <button onClick={() => setShowAddModal(true)} className="btn-secondary text-xs flex items-center gap-1">
              <Plus size={14} /> Add Partner
            </button>
          </div>

          {rosterLoading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500 py-4">
              <Loader2 size={16} className="animate-spin" /> Loading roster…
            </div>
          ) : roster.length === 0 ? (
            <div className="text-sm text-slate-500 py-4 flex items-center gap-2">
              <AlertTriangle size={16} className="text-warning-400" />
              No partners in this store's own network yet — orders won't be visible to anyone until you add some.
            </div>
          ) : (
            <div className="space-y-2">
              {roster.map(r => (
                <div key={r.id} className="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-2 border border-slate-200">
                  <div className="flex items-center gap-3">
                    <Truck size={16} className="text-slate-400" />
                    <div>
                      <p className="text-sm font-medium text-slate-700">{r.partner?.name || 'Unknown partner'}</p>
                      <p className="text-xs text-slate-500">{r.partner?.phone}</p>
                    </div>
                    {r.partner?.location_sharing_active && (
                      <div className="flex flex-col items-start gap-1">
                        <span className="badge badge-success text-[10px]">Online</span>
                        {r.partner?.location_updated_at && (
                          <span className="text-[10px] text-slate-400">
                            seen {formatDistanceToNow(new Date(r.partner.location_updated_at), { addSuffix: true })}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => removePartner(r.partner?.id)}
                    disabled={removingId === r.partner?.id}
                    className="text-slate-400 hover:text-danger-500 transition-colors p-1"
                    title="Remove from network"
                  >
                    {removingId === r.partner?.id ? <Loader2 size={16} className="animate-spin" /> : <X size={16} />}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Change Mode Modal */}
      <Modal isOpen={showModeModal} onClose={() => setShowModeModal(false)} title="Change Delivery Mode">
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-warning-500/10 border border-warning-500/20">
            <div className="flex items-start gap-3">
              <AlertTriangle size={20} className="text-warning-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm text-warning-300 font-medium">Heads up</p>
                <p className="text-sm text-slate-500 mt-1">
                  {isOwn
                    ? 'Switching to General Delivery Partners opens this store\u2019s orders to every eligible nearby partner on the platform.'
                    : 'Switching to Own Delivery Partners means only partners you add to this store\u2019s roster will see its orders. Add at least one partner or orders will have no one to deliver them.'
                  }
                </p>
              </div>
            </div>
          </div>
          <p className="text-sm text-slate-600">
            Current: <StatusBadge status={store.delivery_mode || 'general'} /><br />
            New: <StatusBadge status={isOwn ? 'general' : 'own'} />
          </p>
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setShowModeModal(false)} className="btn-secondary" disabled={savingMode}>Cancel</button>
            <button onClick={toggleDeliveryMode} className="btn-danger" disabled={savingMode}>
              {savingMode ? <Loader2 size={16} className="animate-spin" /> : 'Confirm Change'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Add Partner Modal */}
      <Modal isOpen={showAddModal} onClose={() => { setShowAddModal(false); setSearch(''); setSearchResults([]); }} title="Add Own Delivery Partner">
        <div className="space-y-4">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Search verified partners by name…"
              value={search}
              onChange={(e) => runSearch(e.target.value)}
              autoFocus
            />
          </div>
          {searching ? (
            <div className="flex items-center gap-2 text-sm text-slate-500 py-2">
              <Loader2 size={16} className="animate-spin" /> Searching…
            </div>
          ) : searchResults.length > 0 ? (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {searchResults.map(p => (
                <div key={p.id} className="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-2 border border-slate-200">
                  <div>
                    <p className="text-sm font-medium text-slate-700">{p.name}</p>
                    <p className="text-xs text-slate-500">{p.phone}</p>
                  </div>
                  <button
                    onClick={() => addPartner(p.id)}
                    disabled={addingId === p.id}
                    className="btn-secondary text-xs"
                  >
                    {addingId === p.id ? <Loader2 size={14} className="animate-spin" /> : 'Add'}
                  </button>
                </div>
              ))}
            </div>
          ) : search.trim().length >= 2 ? (
            <p className="text-sm text-slate-500 py-2">No matching verified partners found.</p>
          ) : (
            <p className="text-sm text-slate-500 py-2">Type at least 2 characters to search.</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
