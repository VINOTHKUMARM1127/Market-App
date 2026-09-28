import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { StatusBadge, SectionBadge } from '../../components/shared/StatusBadge';
import Pagination from '../../components/ui/Pagination';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import { Store, Plus, Eye, Search } from 'lucide-react';
import { format } from 'date-fns';

export default function StoreList() {
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [sections, setSections] = useState([]);
  const pageSize = 20;

  useEffect(() => {
    supabase.from('sections').select('id, name').then(({ data }) => setSections(data || []));
  }, []);

  useEffect(() => { fetchStores(); }, [page, statusFilter, modeFilter, sectionFilter, locationFilter]);

  async function fetchStores() {
    setLoading(true);
    try {
      let query = supabase
        .from('stores')
        .select('*, section:sections(name)', { count: 'exact' })
        .eq('is_admin_store', false)
        .order('created_at', { ascending: false });

      if (statusFilter) query = query.eq('status', statusFilter);
      if (modeFilter) query = query.eq('fulfillment_mode', modeFilter);
      if (sectionFilter) query = query.eq('section_id', sectionFilter);
      if (locationFilter === 'has_pin') {
        query = query.not('lat', 'is', null).not('lng', 'is', null);
      } else if (locationFilter === 'missing_pin') {
        query = query.is('lat', null);
      }

      const from = (page - 1) * pageSize;
      query = query.range(from, from + pageSize - 1);

      const { data, error, count } = await query;
      if (error) throw error;
      setStores(data || []);
      setTotalCount(count || 0);
    } catch (err) {
      console.error('Failed to fetch stores:', err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Stores</h1>
          <p className="text-sm text-slate-500 mt-1">{totalCount} total stores</p>
        </div>
        <Link to="/stores/new" className="btn-primary">
          <Plus size={16} /> Add Store
        </Link>
      </div>

      <div className="glass-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="select min-w-[140px]">
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
          <select value={modeFilter} onChange={(e) => { setModeFilter(e.target.value); setPage(1); }} className="select min-w-[170px]">
            <option value="">All Modes</option>
            <option value="self_fulfilled">Self Fulfilled</option>
            <option value="commission_only">Commission Only</option>
          </select>
          <select value={sectionFilter} onChange={(e) => { setSectionFilter(e.target.value); setPage(1); }} className="select min-w-[140px]">
            <option value="">All Sections</option>
            {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select value={locationFilter} onChange={(e) => { setLocationFilter(e.target.value); setPage(1); }} className="select min-w-[140px]">
            <option value="">All Locations</option>
            <option value="has_pin">Pin Set</option>
            <option value="missing_pin">Missing Pin</option>
          </select>
        </div>
      </div>

      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={9} rows={5} /> : stores.length === 0 ? (
          <EmptyState icon={Store} title="No stores found" description="Add your first store to get started." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Store</th>
                    <th>Section</th>
                    <th>Owner</th>
                    <th>Fulfillment</th>
                    <th>Delivery</th>
                    <th>Status</th>
                    <th>Location</th>
                    <th>Client Owned</th>
                    <th>Date</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {stores.map((store) => (
                    <tr key={store.id}>
                      <td className="text-sm font-medium text-slate-700">{store.name}</td>
                      <td>{store.section?.name && <SectionBadge section={store.section.name} />}</td>
                      <td>
                        <p className="text-sm text-slate-600">{store.owner_name || '—'}</p>
                        <p className="text-xs text-slate-500">{store.owner_phone}</p>
                      </td>
                      <td><StatusBadge status={store.fulfillment_mode} /></td>
                      <td>{!store.is_admin_store && <StatusBadge status={store.delivery_mode || 'general'} />}</td>
                      <td><StatusBadge status={store.status} /></td>
                      <td>
                        {store.fulfillment_mode === 'commission_only' ? (
                          <span className="text-slate-400">—</span>
                        ) : store.lat && store.lng ? (
                          <span className="badge badge-success">Pin Set</span>
                        ) : (
                          <span className="badge badge-warning">No Pin</span>
                        )}
                      </td>
                      <td className="text-sm text-slate-500">{store.is_client_owned ? 'Yes' : 'No'}</td>
                      <td className="text-xs text-slate-500">{format(new Date(store.created_at), 'dd MMM yyyy')}</td>
                      <td>
                        <Link to={`/stores/${store.id}`} className="btn-ghost btn-sm"><Eye size={14} /></Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3">
              <Pagination currentPage={page} totalPages={Math.ceil(totalCount / pageSize)} onPageChange={setPage} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}


