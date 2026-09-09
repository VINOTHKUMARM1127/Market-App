import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { EyeOff, Eye, Star, Search, Filter } from 'lucide-react';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../contexts/AuthContext';

export default function Reviews() {
  const toast = useToast();
  const { profile } = useAuth();
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterHidden, setFilterHidden] = useState('all'); // all, visible, hidden
  
  // Moderation Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedReview, setSelectedReview] = useState(null);
  const [hideReason, setHideReason] = useState('');

  useEffect(() => {
    fetchReviews();
  }, []);

  async function fetchReviews() {
    setLoading(true);
    // Join with products and customers
    const { data, error } = await supabase
      .from('reviews')
      .select(`
        *,
        product:products(name),
        customer:users!reviews_customer_id_fkey(name, phone)
      `)
      .order('created_at', { ascending: false });
      
    if (error) toast.error(error.message);
    else setReviews(data || []);
    setLoading(false);
  }

  const filteredReviews = reviews.filter(r => {
    if (filterHidden === 'visible' && r.is_hidden) return false;
    if (filterHidden === 'hidden' && !r.is_hidden) return false;
    
    if (searchTerm) {
      const search = searchTerm.toLowerCase();
      return (
        r.product?.name?.toLowerCase().includes(search) ||
        r.customer?.name?.toLowerCase().includes(search) ||
        r.comment?.toLowerCase().includes(search) ||
        r.order_id?.toLowerCase().includes(search)
      );
    }
    return true;
  });

  function openModerateModal(review) {
    setSelectedReview(review);
    setHideReason(review.hidden_reason || '');
    setIsModalOpen(true);
  }

  async function handleToggleVisibility(e) {
    e.preventDefault();
    if (!selectedReview) return;
    
    const willHide = !selectedReview.is_hidden;
    if (willHide && !hideReason.trim()) {
      toast.error('Please provide a reason for hiding this review');
      return;
    }

    try {
      const payload = willHide ? {
        is_hidden: true,
        hidden_reason: hideReason.trim(),
        hidden_at: new Date().toISOString(),
        hidden_by: profile.id
      } : {
        is_hidden: false,
        hidden_reason: null,
        hidden_at: null,
        hidden_by: null
      };

      const { error } = await supabase
        .from('reviews')
        .update(payload)
        .eq('id', selectedReview.id);

      if (error) throw error;
      
      toast.success(willHide ? 'Review hidden from public' : 'Review restored');
      setIsModalOpen(false);
      fetchReviews();
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">Reviews & Moderation</h1>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            type="text"
            placeholder="Search by product, customer, or comment..."
            className="input pl-10 w-full"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter size={18} className="text-slate-400" />
          <select 
            className="input" 
            value={filterHidden} 
            onChange={(e) => setFilterHidden(e.target.value)}
          >
            <option value="all">All Reviews</option>
            <option value="visible">Visible Only</option>
            <option value="hidden">Hidden Only</option>
          </select>
        </div>
      </div>

      {/* List */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-500">Loading reviews...</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Product</th>
                <th>Customer</th>
                <th>Rating</th>
                <th>Comment</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredReviews.length === 0 ? (
                <tr><td colSpan="7" className="text-center py-8 text-slate-500">No reviews found</td></tr>
              ) : filteredReviews.map((r) => (
                <tr key={r.id} className={r.is_hidden ? 'bg-slate-50 opacity-75' : ''}>
                  <td className="whitespace-nowrap">
                    {new Date(r.created_at).toLocaleDateString()}
                  </td>
                  <td>
                    <p className="font-medium text-slate-800">{r.product?.name || 'Unknown Product'}</p>
                    <p className="text-xs text-slate-500 font-mono">Order {r.order_id?.slice(0,8)}</p>
                  </td>
                  <td>
                    <p className="text-sm">{r.customer?.name || 'Unknown'}</p>
                  </td>
                  <td>
                    <div className="flex items-center gap-1 text-warning-500">
                      <span>{r.rating}</span>
                      <Star size={14} fill="currentColor" />
                    </div>
                  </td>
                  <td className="max-w-xs">
                    <p className="text-sm truncate" title={r.comment}>{r.comment || '-'}</p>
                  </td>
                  <td>
                    {r.is_hidden ? (
                      <span className="badge badge-danger">Hidden</span>
                    ) : (
                      <span className="badge badge-success">Visible</span>
                    )}
                  </td>
                  <td className="text-right">
                    <button 
                      onClick={() => openModerateModal(r)} 
                      className={`btn-ghost p-2 ${r.is_hidden ? 'text-brand-600' : 'text-slate-500 hover:text-danger-600'}`}
                      title={r.is_hidden ? "Restore Review" : "Hide Review"}
                    >
                      {r.is_hidden ? <Eye size={16} /> : <EyeOff size={16} />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Moderation Modal */}
      {isModalOpen && selectedReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-6 border-b border-slate-100">
              <h3 className="text-xl font-bold text-slate-800">
                {selectedReview.is_hidden ? 'Restore Review' : 'Hide Review'}
              </h3>
            </div>
            
            <form onSubmit={handleToggleVisibility} className="p-6 space-y-4">
              <div className="p-3 bg-slate-50 rounded-lg space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{selectedReview.customer?.name}</span>
                  <div className="flex items-center gap-1 text-warning-500 text-sm">
                    {selectedReview.rating} <Star size={12} fill="currentColor" />
                  </div>
                </div>
                {selectedReview.comment && (
                  <p className="text-sm text-slate-600 italic">"{selectedReview.comment}"</p>
                )}
              </div>

              {!selectedReview.is_hidden ? (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Reason for hiding</label>
                  <textarea 
                    required
                    value={hideReason} 
                    onChange={e => setHideReason(e.target.value)} 
                    className="input min-h-[100px]" 
                    placeholder="e.g. Inappropriate language, spam..."
                  />
                  <p className="text-xs text-slate-500 mt-1">This review will be removed from public view and product rating aggregates.</p>
                </div>
              ) : (
                <div className="bg-amber-50 text-amber-800 p-3 rounded-lg text-sm">
                  <p className="font-medium mb-1">Currently hidden because:</p>
                  <p>"{selectedReview.hidden_reason}"</p>
                  <p className="mt-2 text-xs opacity-80">Restoring this review will make it public again.</p>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button type="button" onClick={() => setIsModalOpen(false)} className="btn-ghost">Cancel</button>
                <button type="submit" className={selectedReview.is_hidden ? 'btn-primary' : 'btn-danger'}>
                  {selectedReview.is_hidden ? 'Restore to Public' : 'Hide Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
