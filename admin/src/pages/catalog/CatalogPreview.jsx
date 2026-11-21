import React, { useState, useEffect } from 'react';
import { FolderTree, ChevronRight, ChevronDown, Package, Layers, Search, RefreshCw, Eye, Sparkles, ExternalLink } from 'lucide-react';
import supabase from '../../lib/supabase';
import { useToast } from '../../components/ui/Toast';

export default function CatalogPreview() {
  const toast = useToast();
  const [tree, setTree] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [expandedNodes, setExpandedNodes] = useState({});
  const [selectedL3, setSelectedL3] = useState(null);
  const [l3Products, setL3Products] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  async function loadTree() {
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_catalog_tree', { p_include_inactive: true });
      if (error) throw error;
      setTree(data || []);

      // Default expand all groups and sections
      const initialExpanded = {};
      (data || []).forEach((g) => {
        initialExpanded[`g-${g.id}`] = true;
        (g.sections || []).forEach((s) => {
          initialExpanded[`s-${s.id}`] = true;
        });
      });
      setExpandedNodes(initialExpanded);
    } catch (err) {
      console.error('Failed to load catalog tree:', err);
      toast.error('Failed to load catalog tree');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTree();
  }, []);

  function toggleNode(nodeId) {
    setExpandedNodes((prev) => ({ ...prev, [nodeId]: !prev[nodeId] }));
  }

  function expandAll() {
    const all = {};
    tree.forEach((g) => {
      all[`g-${g.id}`] = true;
      (g.sections || []).forEach((s) => {
        all[`s-${s.id}`] = true;
        (s.categories || []).forEach((c) => {
          all[`c-${c.id}`] = true;
        });
      });
    });
    setExpandedNodes(all);
  }

  function collapseAll() {
    setExpandedNodes({});
  }

  async function viewL3Products(sub) {
    setSelectedL3(sub);
    setLoadingProducts(true);
    try {
      const { data, error } = await supabase
        .from('products')
        .select('id, name, slug, brand, sku, price, default_price, mrp, stock_quantity, is_active, is_featured')
        .eq('category_id', sub.id)
        .order('name');
      if (error) throw error;
      setL3Products(data || []);
    } catch (err) {
      toast.error('Failed to load products for subcategory');
    } finally {
      setLoadingProducts(false);
    }
  }

  // Filter tree based on search
  const cleanSearch = search.trim().toLowerCase();

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <FolderTree className="text-brand-600" size={24} />
            Catalog Hierarchy Preview
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Complete visual tree: Customer Groups (L0) → Sections (L1) → Categories (L2) → Leaf Subcategories (L3) with live product counts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={expandAll} className="btn-secondary btn-sm">
            Expand All
          </button>
          <button onClick={collapseAll} className="btn-secondary btn-sm">
            Collapse All
          </button>
          <button onClick={loadTree} className="btn-secondary btn-sm flex items-center gap-1.5">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="glass-card p-3 flex items-center gap-2 max-w-md">
        <Search size={16} className="text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter tree by category or section name..."
          className="bg-transparent border-none outline-none text-sm w-full text-slate-800 placeholder-slate-400"
        />
      </div>

      {/* Main Split View: Tree (Left) | Leaf Product Drill-down (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tree Column */}
        <div className="lg:col-span-8 glass-card p-6 space-y-3">
          {loading ? (
            <div className="flex items-center justify-center py-20 text-sm text-slate-500">
              <RefreshCw size={18} className="animate-spin text-brand-600 mr-2" />
              Loading complete catalog structure...
            </div>
          ) : tree.length === 0 ? (
            <p className="text-center py-12 text-slate-400 text-sm">No catalog hierarchy found</p>
          ) : (
            <div className="space-y-4">
              {tree.map((group) => {
                const gKey = `g-${group.id}`;
                const isGExpanded = !!expandedNodes[gKey];
                const groupSections = group.sections || [];

                return (
                  <div key={group.id} className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white shadow-sm">
                    {/* Level 0: Section Group Header */}
                    <div
                      onClick={() => toggleNode(gKey)}
                      className="p-3.5 bg-slate-50/80 hover:bg-slate-100/70 border-b border-slate-200/60 flex items-center justify-between cursor-pointer select-none transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        {isGExpanded ? <ChevronDown size={18} className="text-slate-500" /> : <ChevronRight size={18} className="text-slate-400" />}
                        <span className="w-2.5 h-2.5 rounded-full bg-brand-600" />
                        <h2 className="text-sm font-bold text-slate-800">{group.name}</h2>
                        <span className="text-[11px] text-slate-400 font-mono">({group.slug})</span>
                      </div>
                      <span className="text-xs font-semibold text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-full shadow-2xs">
                        {groupSections.length} sections
                      </span>
                    </div>

                    {/* Level 1: Sections */}
                    {isGExpanded && (
                      <div className="p-3 space-y-3 bg-slate-50/30">
                        {groupSections.map((sec) => {
                          const sKey = `s-${sec.id}`;
                          const isSExpanded = !!expandedNodes[sKey];
                          const secCats = sec.categories || [];
                          const totalSecProducts = secCats.reduce((acc, c) => acc + (c.product_count || 0), 0);

                          return (
                            <div key={sec.id} className="border border-slate-200/70 rounded-xl bg-white overflow-hidden">
                              <div
                                onClick={() => toggleNode(sKey)}
                                className="p-3 hover:bg-slate-50/80 flex items-center justify-between cursor-pointer select-none transition-colors"
                              >
                                <div className="flex items-center gap-2">
                                  {isSExpanded ? <ChevronDown size={16} className="text-slate-500" /> : <ChevronRight size={16} className="text-slate-400" />}
                                  <Layers size={16} style={{ color: sec.theme_color || '#22c55e' }} />
                                  <span className="text-sm font-semibold text-slate-800">{sec.name}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-medium text-slate-500">
                                    {secCats.length} L2 categories
                                  </span>
                                  <span className="text-[11px] font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-full border border-brand-100">
                                    {totalSecProducts} prods
                                  </span>
                                </div>
                              </div>

                              {/* Level 2: Top-Level Categories */}
                              {isSExpanded && (
                                <div className="p-3 pt-1 space-y-2 border-t border-slate-100">
                                  {secCats.length === 0 ? (
                                    <p className="text-xs text-slate-400 pl-6 py-2">No categories in this section</p>
                                  ) : (
                                    secCats.map((cat) => {
                                      const cKey = `c-${cat.id}`;
                                      const isCExpanded = !!expandedNodes[cKey];
                                      const subs = cat.subcategories || [];

                                      return (
                                        <div key={cat.id} className="border border-slate-100 rounded-lg overflow-hidden bg-slate-50/40">
                                          <div
                                            onClick={() => toggleNode(cKey)}
                                            className="p-2.5 hover:bg-slate-100/60 flex items-center justify-between cursor-pointer select-none transition-colors"
                                          >
                                            <div className="flex items-center gap-2 pl-2">
                                              {subs.length > 0 ? (
                                                isCExpanded ? <ChevronDown size={14} className="text-slate-500" /> : <ChevronRight size={14} className="text-slate-400" />
                                              ) : (
                                                <span className="w-3.5" />
                                              )}
                                              <span className="text-xs font-bold text-slate-700">📁 {cat.name}</span>
                                              <span className="text-[10px] uppercase font-mono text-slate-400">[{cat.item_type}]</span>
                                            </div>
                                            <div className="flex items-center gap-2 text-xs">
                                              <span className="text-[11px] text-slate-400">{subs.length} subcategories</span>
                                              <span className="text-[11px] font-semibold text-slate-600 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                                {cat.product_count || 0} items
                                              </span>
                                            </div>
                                          </div>

                                          {/* Level 3: Leaf Subcategories */}
                                          {isCExpanded && subs.length > 0 && (
                                            <div className="p-2 pt-0 space-y-1 pl-8 bg-white border-t border-slate-100">
                                              {subs.map((sub) => {
                                                const isSelected = selectedL3?.id === sub.id;
                                                return (
                                                  <div
                                                    key={sub.id}
                                                    onClick={() => viewL3Products(sub)}
                                                    className={`p-2 rounded-lg flex items-center justify-between text-xs cursor-pointer transition-colors ${
                                                      isSelected ? 'bg-brand-50 border border-brand-300 text-brand-900 font-bold' : 'hover:bg-slate-50 text-slate-700 border border-transparent'
                                                    }`}
                                                  >
                                                    <div className="flex items-center gap-2">
                                                      <span className="text-slate-400">└─ 📄</span>
                                                      <span>{sub.name}</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                                        sub.product_count > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                                                      }`}>
                                                        {sub.product_count} products
                                                      </span>
                                                      <Eye size={13} className={isSelected ? 'text-brand-600' : 'text-slate-400'} />
                                                    </div>
                                                  </div>
                                                );
                                              })}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Drill-Down Column (Right) */}
        <div className="lg:col-span-4 glass-card p-5 sticky top-6">
          <div className="border-b border-slate-100 pb-3 mb-4">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Package size={16} className="text-brand-600" />
              Subcategory Products Drill-Down
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {selectedL3 ? `Viewing live products in "${selectedL3.name}"` : 'Click on any leaf subcategory to view attached products'}
            </p>
          </div>

          {selectedL3 ? (
            <div className="space-y-3">
              <div className="p-3 bg-brand-50/60 border border-brand-100 rounded-xl flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-brand-900">{selectedL3.name}</p>
                  <p className="text-[10px] text-brand-600">ID: {selectedL3.id.slice(0, 8)}...</p>
                </div>
                <span className="badge badge-success text-xs font-bold">{l3Products.length} Live Products</span>
              </div>

              {loadingProducts ? (
                <div className="flex items-center justify-center py-12 text-xs text-slate-500">
                  <RefreshCw size={14} className="animate-spin text-brand-600 mr-2" /> Loading products...
                </div>
              ) : l3Products.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  No active products currently assigned to this subcategory.
                </div>
              ) : (
                <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                  {l3Products.map((p) => (
                    <div key={p.id} className="p-2.5 rounded-lg border border-slate-200/80 bg-white shadow-2xs hover:border-slate-300">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-slate-800 line-clamp-1">{p.name}</p>
                        <span className="text-xs font-bold text-slate-900">₹{p.default_price || p.price}</span>
                      </div>
                      <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400 font-mono">
                        <span>{p.sku || 'NO-SKU'}</span>
                        <span className={p.stock_quantity > 0 ? 'text-emerald-600 font-semibold' : 'text-rose-500'}>
                          Stock: {p.stock_quantity}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="py-20 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              <Eye size={28} className="mx-auto text-slate-300 mb-2" />
              Select any L3 leaf category from the left tree to inspect its products.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
