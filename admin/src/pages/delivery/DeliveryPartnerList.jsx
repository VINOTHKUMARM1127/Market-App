import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { StatusBadge } from '../../components/shared/StatusBadge';
import Pagination from '../../components/ui/Pagination';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import { Truck, Eye, MapPin, List, Map } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import '../../lib/leafletIcon'; // shared default-icon fix

export default function DeliveryPartnerList() {
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [kycFilter, setKycFilter] = useState('');
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'map'
  const pageSize = 20;

  useEffect(() => { fetch(); }, [page, kycFilter, viewMode]);

  async function fetch() {
    setLoading(true);
    let query = supabase.from('delivery_partners').select('*', { count: 'exact' }).order('created_at', { ascending: false });
    
    if (viewMode === 'list') {
      if (kycFilter) query = query.eq('kyc_status', kycFilter);
      const from = (page - 1) * pageSize;
      query = query.range(from, from + pageSize - 1);
    } else {
      // In map view, we only want online, verified partners with coordinates
      query = query.eq('verified', true)
                   .eq('location_sharing_active', true)
                   .not('current_lat', 'is', null)
                   .not('current_lng', 'is', null)
                   .limit(100);
    }

    const { data, count } = await query;
    setPartners(data || []);
    if (viewMode === 'list') setTotalCount(count || 0);
    setLoading(false);
  }

  function renderMap() {
    // Erode default center if no partners
    const center = partners.length > 0 ? [partners[0].current_lat, partners[0].current_lng] : [11.341, 77.717];
    
    return (
      <div className="h-[600px] w-full rounded-xl overflow-hidden border border-white/10 relative z-0">
        <MapContainer center={center} zoom={13} style={{ height: '100%', width: '100%' }}>
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {partners.map(p => (
            <Marker key={p.id} position={[p.current_lat, p.current_lng]}>
              <Popup>
                <div className="text-sm">
                  <div className="font-bold">{p.name}</div>
                  <div className="text-slate-500">{p.phone}</div>
                  <div className="mt-1 text-xs">
                    Updated: {p.location_updated_at ? formatDistanceToNow(new Date(p.location_updated_at), { addSuffix: true }) : 'Unknown'}
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Delivery Partners</h1>
          <p className="text-sm text-slate-500 mt-1">{viewMode === 'list' ? `${totalCount} total` : `${partners.length} online`}</p>
        </div>
        <div className="flex bg-surface rounded-lg p-1 border border-white/10">
          <button onClick={() => setViewMode('list')} className={`px-4 py-2 rounded-md flex items-center gap-2 text-sm transition-colors ${viewMode === 'list' ? 'bg-slate-100 text-slate-800' : 'text-slate-500 hover:text-slate-800'}`}>
            <List size={16} /> List
          </button>
          <button onClick={() => setViewMode('map')} className={`px-4 py-2 rounded-md flex items-center gap-2 text-sm transition-colors ${viewMode === 'map' ? 'bg-slate-100 text-slate-800' : 'text-slate-500 hover:text-slate-800'}`}>
            <Map size={16} /> Live Map
          </button>
        </div>
      </div>
      
      {viewMode === 'list' && (
        <div className="glass-card p-4">
          <select value={kycFilter} onChange={(e) => { setKycFilter(e.target.value); setPage(1); }} className="select min-w-[150px]">
            <option value="">All KYC Status</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      )}
      
      <div className="glass-card overflow-hidden">
        {loading ? <SkeletonTable columns={7} rows={5} /> : partners.length === 0 ? (
          <EmptyState icon={viewMode === 'map' ? MapPin : Truck} title={viewMode === 'map' ? "No partners online" : "No delivery partners"} />
        ) : viewMode === 'map' ? (
          renderMap()
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr><th>Name</th><th>Phone</th><th>KYC</th><th>Verified</th><th>Location</th><th></th></tr></thead>
                <tbody>
                  {partners.map((p) => (
                    <tr key={p.id}>
                      <td className="text-sm text-slate-700">{p.name}</td>
                      <td className="text-sm text-slate-600">{p.phone}</td>
                      <td><StatusBadge status={p.kyc_status} /></td>
                      <td>{p.verified ? <span className="badge badge-success">Yes</span> : <span className="badge badge-neutral">No</span>}</td>
                      <td>
                        <div className="flex items-center gap-1">
                          {p.location_sharing_active ? <MapPin size={14} className="text-success-400" /> : <MapPin size={14} className="text-gray-600" />}
                          {p.location_sharing_active && p.location_updated_at && (
                            <span className="text-[10px] text-slate-500">
                              {formatDistanceToNow(new Date(p.location_updated_at), { addSuffix: true })}
                            </span>
                          )}
                        </div>
                      </td>
                      <td><Link to={`/delivery/${p.id}`} className="btn-ghost btn-sm"><Eye size={14} /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3"><Pagination currentPage={page} totalPages={Math.ceil(totalCount / pageSize)} onPageChange={setPage} /></div>
          </>
        )}
      </div>
    </div>
  );
}


