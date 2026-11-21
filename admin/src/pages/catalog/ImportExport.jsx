import React, { useState, useEffect } from 'react';
import { Download, Upload, FileSpreadsheet, FileJson, CheckCircle2, AlertTriangle, XCircle, ArrowRight, RefreshCw, FileText } from 'lucide-react';
import supabase from '../../lib/supabase';
import { useToast } from '../../components/ui/Toast';

export default function ImportExport() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('import'); // 'import' | 'export'
  const [categories, setCategories] = useState([]);
  const [sections, setSections] = useState([]);
  const [loadingMeta, setLoadingMeta] = useState(true);

  // Import State
  const [importFile, setImportFile] = useState(null);
  const [dryRunRows, setDryRunRows] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importStats, setImportStats] = useState({ total: 0, valid: 0, errors: 0 });

  // Export State
  const [exportFormat, setExportFormat] = useState('csv'); // 'csv' | 'json'
  const [exportSectionId, setExportSectionId] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    async function loadMeta() {
      try {
        const [secRes, catRes] = await Promise.all([
          supabase.from('sections').select('id, name').order('sort_order'),
          supabase.from('categories').select('id, name, slug, section_id, parent_id, item_type').order('sort_order'),
        ]);
        setSections(secRes.data || []);
        setCategories(catRes.data || []);
      } catch (err) {
        toast.error('Failed to load catalog metadata');
      } finally {
        setLoadingMeta(false);
      }
    }
    loadMeta();
  }, [toast]);

  // ── CSV PARSER HELPER ───────────────────────────────────────
  function parseCSV(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];

    const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
    const rows = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      // Basic CSV field regex matching quoted or unquoted values
      const values = [];
      let inQuotes = false;
      let curVal = '';

      for (let c = 0; c < line.length; c++) {
        const char = line[c];
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
          values.push(curVal.trim());
          curVal = '';
        } else {
          curVal += char;
        }
      }
      values.push(curVal.trim());

      const rowObj = {};
      headers.forEach((h, idx) => {
        rowObj[h] = values[idx]?.replace(/^"|"$/g, '') || '';
      });
      rows.push(rowObj);
    }
    return rows;
  }

  // ── DRY-RUN ANALYSIS ────────────────────────────────────────
  async function handleFileSelect(file) {
    if (!file) return;
    setImportFile(file);
    setAnalyzing(true);
    setDryRunRows([]);

    try {
      const text = await file.text();
      let rawData = [];

      if (file.name.endsWith('.json')) {
        rawData = JSON.parse(text);
        if (!Array.isArray(rawData)) rawData = [rawData];
      } else {
        rawData = parseCSV(text);
      }

      if (rawData.length === 0) {
        toast.error('File contains no product data');
        setAnalyzing(false);
        return;
      }

      // Check existing slugs in database
      const slugsToCheck = rawData.map((r) => r.slug || r.name?.toLowerCase().replace(/[^a-z0-9]+/g, '-')).filter(Boolean);
      const { data: existingProducts } = await supabase
        .from('products')
        .select('id, slug, name')
        .in('slug', slugsToCheck.slice(0, 500));

      const existingSlugSet = new Set((existingProducts || []).map((p) => p.slug));

      // Build category lookup maps
      const catById = new Map(categories.map((c) => [c.id, c]));
      const catBySlug = new Map(categories.filter((c) => c.slug).map((c) => [c.slug.toLowerCase(), c]));
      const catByName = new Map(categories.map((c) => [c.name.toLowerCase().trim(), c]));

      let validCount = 0;
      let errorCount = 0;

      const analyzed = rawData.map((row, index) => {
        const errors = [];
        const warnings = [];

        // Validate Name
        const name = (row.name || '').trim();
        if (!name) errors.push('Missing product name');

        // Resolve Category
        let matchedCat = null;
        if (row.category_id && catById.has(row.category_id)) {
          matchedCat = catById.get(row.category_id);
        } else if (row.category_slug && catBySlug.has(row.category_slug.toLowerCase())) {
          matchedCat = catBySlug.get(row.category_slug.toLowerCase());
        } else if (row.category_name && catByName.has(row.category_name.toLowerCase().trim())) {
          matchedCat = catByName.get(row.category_name.toLowerCase().trim());
        }

        if (!matchedCat) {
          errors.push(`Category not found: "${row.category_slug || row.category_name || row.category_id || 'none'}"`);
        } else if (!matchedCat.parent_id) {
          errors.push(`Category "${matchedCat.name}" is a top-level L2 category. Products must be in a leaf L3 subcategory.`);
        } else if (matchedCat.item_type === 'service') {
          errors.push(`Category "${matchedCat.name}" is a Service. Products cannot be added to service categories.`);
        }

        // Validate Price
        const price = parseFloat(row.price || row.selling_price || 0);
        const mrp = row.mrp ? parseFloat(row.mrp) : null;
        const discountPrice = row.discount_price ? parseFloat(row.discount_price) : null;
        const stockQuantity = parseInt(row.stock_quantity || row.stock || '0', 10);

        if (isNaN(price) || price < 0) {
          errors.push('Price must be a valid positive number');
        }
        if (mrp !== null && mrp < price) {
          warnings.push('MRP is less than selling price');
        }
        if (discountPrice !== null && discountPrice > price) {
          errors.push('Discount price cannot exceed selling price');
        }
        if (isNaN(stockQuantity) || stockQuantity < 0) {
          warnings.push('Stock is invalid; defaulting to 0');
        }

        // Action detection
        const slug = (row.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).trim();
        const isUpdate = existingSlugSet.has(slug);

        if (errors.length === 0) validCount++;
        else errorCount++;

        return {
          rowNum: index + 1,
          name,
          slug,
          brand: row.brand || '',
          sku: row.sku || '',
          categoryName: matchedCat?.name || row.category_name || '',
          categoryId: matchedCat?.id || null,
          sectionId: matchedCat?.section_id || null,
          price,
          mrp,
          discountPrice,
          stockQuantity: isNaN(stockQuantity) ? 0 : stockQuantity,
          unit: row.unit || '1 Pack',
          action: isUpdate ? 'Update' : 'Insert',
          status: errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'valid',
          errors,
          warnings,
          rawData: row,
        };
      });

      setDryRunRows(analyzed);
      setImportStats({ total: rawData.length, valid: validCount, errors: errorCount });
      toast.success(`Parsed ${rawData.length} rows (${validCount} valid, ${errorCount} errors)`);
    } catch (err) {
      console.error('Import analysis failed:', err);
      toast.error('Failed to parse file: ' + err.message);
    } finally {
      setAnalyzing(false);
    }
  }

  // ── COMMIT IMPORT TO SUPABASE ───────────────────────────────
  async function commitImport() {
    const validRows = dryRunRows.filter((r) => r.status !== 'error');
    if (validRows.length === 0) {
      toast.error('No valid rows to import');
      return;
    }

    setImporting(true);
    let successCount = 0;
    let failCount = 0;

    try {
      for (const row of validRows) {
        try {
          const payload = {
            name: row.name,
            slug: row.slug || (row.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Math.random().toString(36).substring(2, 7)),
            brand: row.brand || null,
            sku: row.sku || ('PRD-' + Math.random().toString(36).substring(2, 8).toUpperCase()),
            unit: row.unit || '1 Pack',
            price: row.price,
            default_price: row.price,
            min_price: row.price,
            mrp: row.mrp,
            discount_price: row.discountPrice,
            stock_quantity: row.stockQuantity,
            category_id: row.categoryId,
            section_id: row.sectionId,
            is_active: true,
          };

          const { data: inserted, error } = await supabase
            .from('products')
            .upsert(payload, { onConflict: 'slug' })
            .select('id')
            .single();

          if (error) throw error;

          // Ensure default variant exists
          if (inserted?.id) {
            await supabase.from('product_variants').upsert(
              {
                product_id: inserted.id,
                label: row.unit || 'Standard Pack',
                price: row.price,
                mrp: row.mrp,
                sku: (row.sku || 'PRD') + '-VAR1',
                is_default: true,
                is_active: true,
              },
              { onConflict: 'product_id,is_default' }
            );
          }

          successCount++;
        } catch (err) {
          console.error(`Row ${row.rowNum} failed:`, err);
          failCount++;
        }
      }

      toast.success(`Successfully imported ${successCount} products! (${failCount} failed)`);
      setImportFile(null);
      setDryRunRows([]);
      setImportStats({ total: 0, valid: 0, errors: 0 });
    } catch (err) {
      toast.error('Import execution error: ' + err.message);
    } finally {
      setImporting(false);
    }
  }

  // ── EXPORT CATALOG ──────────────────────────────────────────
  async function executeExport() {
    setExporting(true);
    try {
      let query = supabase
        .from('products')
        .select(`
          name, slug, brand, sku, unit, price, default_price, mrp, discount_price, stock_quantity, is_active,
          section:sections(name),
          category:categories(name, slug)
        `)
        .eq('is_active', true)
        .order('name');

      if (exportSectionId) {
        query = query.eq('section_id', exportSectionId);
      }

      const { data, error } = await query;
      if (error) throw error;

      if (!data || data.length === 0) {
        toast.info('No products found matching export criteria');
        setExporting(false);
        return;
      }

      const flat = data.map((p) => ({
        name: p.name,
        slug: p.slug,
        brand: p.brand || '',
        sku: p.sku || '',
        category_name: p.category?.name || '',
        category_slug: p.category?.slug || '',
        section_name: p.section?.name || '',
        unit: p.unit || '',
        price: p.default_price || p.price || 0,
        mrp: p.mrp || '',
        discount_price: p.discount_price || '',
        stock_quantity: p.stock_quantity || 0,
        is_active: p.is_active ? 'true' : 'false',
      }));

      let blob;
      let filename;

      if (exportFormat === 'json') {
        blob = new Blob([JSON.stringify(flat, null, 2)], { type: 'application/json' });
        filename = `door2life-catalog-${new Date().toISOString().slice(0, 10)}.json`;
      } else {
        const headers = Object.keys(flat[0]);
        const csvContent = [
          headers.join(','),
          ...flat.map((row) =>
            headers
              .map((h) => {
                const val = String(row[h] ?? '').replace(/"/g, '""');
                return val.includes(',') || val.includes('"') || val.includes('\n') ? `"${val}"` : val;
              })
              .join(',')
          ),
        ].join('\n');

        blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        filename = `door2life-catalog-${new Date().toISOString().slice(0, 10)}.csv`;
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success(`Exported ${flat.length} products to ${filename}`);
    } catch (err) {
      toast.error('Export failed: ' + err.message);
    } finally {
      setExporting(false);
    }
  }

  // ── DOWNLOAD TEMPLATE ───────────────────────────────────────
  function downloadSampleTemplate() {
    const sampleHeaders = 'name,slug,brand,sku,category_name,unit,price,mrp,discount_price,stock_quantity';
    const sampleRows = [
      'Ponni Raw Rice (25kg Bag),ponni-raw-rice-25kg,India Gate,RIC-001,Raw & Boiled Rice,25 kg,1299,1450,1299,50',
      'Basmati Rice (1kg Pouch),basmati-rice-1kg,Daawat,RIC-002,Basmati Rice,1 kg,149,180,149,120',
      'Amul Taaza Milk (1L),amul-taaza-milk-1l,Amul,DRY-001,Milk,1 L,72,76,72,200',
    ];
    const csvContent = [sampleHeaders, ...sampleRows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'catalog-sample-template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Catalog Import & Export</h1>
          <p className="text-sm text-slate-500 mt-1">
            Bulk upload products with dry-run validation preview, or export the catalog in CSV / JSON format.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('import')}
            className={`btn-sm flex items-center gap-2 ${activeTab === 'import' ? 'btn-primary' : 'btn-secondary'}`}
          >
            <Upload size={14} /> Import Products
          </button>
          <button
            onClick={() => setActiveTab('export')}
            className={`btn-sm flex items-center gap-2 ${activeTab === 'export' ? 'btn-primary' : 'btn-secondary'}`}
          >
            <Download size={14} /> Export Catalog
          </button>
        </div>
      </div>

      {activeTab === 'import' ? (
        <div className="space-y-6">
          {/* File Upload Box */}
          <div className="glass-card p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                  <FileSpreadsheet className="text-brand-600" size={18} />
                  Upload Product Spreadsheet
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Supports .csv and .json files. Every row is analyzed and validated before any database changes are made.
                </p>
              </div>
              <button
                onClick={downloadSampleTemplate}
                className="btn-secondary btn-sm flex items-center gap-1.5 self-start"
              >
                <FileText size={14} /> Download Sample CSV
              </button>
            </div>

            <div className="mt-5">
              <label className="border-2 border-dashed border-slate-300 hover:border-brand-500 rounded-2xl p-8 flex flex-col items-center justify-center cursor-pointer bg-slate-50/50 hover:bg-slate-50 transition-colors">
                <Upload size={32} className="text-slate-400 mb-2" />
                <span className="text-sm font-semibold text-slate-700">
                  {importFile ? importFile.name : 'Click to browse or drop your CSV / JSON file here'}
                </span>
                <span className="text-xs text-slate-400 mt-1">
                  Required columns: name, category_name (or category_slug), price, stock_quantity
                </span>
                <input
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  className="hidden"
                  onChange={(e) => handleFileSelect(e.target.files?.[0])}
                />
              </label>
            </div>

            {analyzing && (
              <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-600">
                <RefreshCw size={16} className="animate-spin text-brand-600" />
                Validating catalog rows against database schema...
              </div>
            )}
          </div>

          {/* Dry Run Preview Table */}
          {dryRunRows.length > 0 && (
            <div className="glass-card p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-slate-800">Dry-Run Validation Preview</h3>
                  <p className="text-xs text-slate-500">
                    Review row statuses below. Rows with errors will be skipped during commit.
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    <span className="flex items-center gap-1 text-emerald-600">
                      <CheckCircle2 size={14} /> {importStats.valid} Valid
                    </span>
                    <span className="flex items-center gap-1 text-rose-600">
                      <XCircle size={14} /> {importStats.errors} Errors
                    </span>
                  </div>
                  <button
                    onClick={commitImport}
                    disabled={importing || importStats.valid === 0}
                    className="btn-primary btn-sm min-w-[140px] flex items-center justify-center gap-2"
                  >
                    {importing ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" /> Committing...
                      </>
                    ) : (
                      <>
                        Commit {importStats.valid} Products <ArrowRight size={14} />
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[480px]">
                <table className="data-table text-xs">
                  <thead className="sticky top-0 bg-slate-50 z-10">
                    <tr>
                      <th className="w-12">#</th>
                      <th>Status</th>
                      <th>Action</th>
                      <th>Name</th>
                      <th>Category</th>
                      <th>Price</th>
                      <th>Stock</th>
                      <th>Notes / Issues</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dryRunRows.map((row) => (
                      <tr key={row.rowNum} className={row.status === 'error' ? 'bg-rose-50/40' : undefined}>
                        <td className="font-mono text-slate-400">{row.rowNum}</td>
                        <td>
                          {row.status === 'valid' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
                              <CheckCircle2 size={12} /> Ready
                            </span>
                          )}
                          {row.status === 'warning' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded-full">
                              <AlertTriangle size={12} /> Warning
                            </span>
                          )}
                          {row.status === 'error' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
                              <XCircle size={12} /> Rejected
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={`badge ${row.action === 'Insert' ? 'badge-info' : 'badge-neutral'}`}>
                            {row.action}
                          </span>
                        </td>
                        <td className="font-semibold text-slate-800">
                          {row.name}
                          {row.brand && <span className="block text-[10px] text-slate-400">{row.brand}</span>}
                        </td>
                        <td>{row.categoryName || '—'}</td>
                        <td className="font-semibold">₹{row.price}</td>
                        <td>{row.stockQuantity}</td>
                        <td>
                          {row.errors.map((err, i) => (
                            <p key={i} className="text-[11px] text-rose-600 font-medium">⚠️ {err}</p>
                          ))}
                          {row.warnings.map((warn, i) => (
                            <p key={i} className="text-[11px] text-amber-600">ℹ️ {warn}</p>
                          ))}
                          {row.errors.length === 0 && row.warnings.length === 0 && (
                            <span className="text-[11px] text-slate-400">All fields verified</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Export Tab */
        <div className="glass-card p-6 space-y-6 max-w-2xl">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <Download className="text-brand-600" size={18} />
              Export Catalog Dataset
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Extract live products with categories, pricing, variants, and stock counts into an offline backup file.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="input-label">Export Format</label>
              <div className="grid grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setExportFormat('csv')}
                  className={`p-4 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                    exportFormat === 'csv'
                      ? 'border-brand-500 bg-brand-50/40 text-brand-900'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <FileSpreadsheet size={24} className={exportFormat === 'csv' ? 'text-brand-600' : 'text-slate-400'} />
                  <div>
                    <p className="text-sm font-bold">CSV Spreadsheet</p>
                    <p className="text-xs text-slate-400">Compatible with Excel, Sheets, Numbers</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setExportFormat('json')}
                  className={`p-4 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                    exportFormat === 'json'
                      ? 'border-brand-500 bg-brand-50/40 text-brand-900'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <FileJson size={24} className={exportFormat === 'json' ? 'text-brand-600' : 'text-slate-400'} />
                  <div>
                    <p className="text-sm font-bold">JSON Data</p>
                    <p className="text-xs text-slate-400">Standard structured format for migrations</p>
                  </div>
                </button>
              </div>
            </div>

            <div>
              <label className="input-label">Filter by Section</label>
              <select
                className="select"
                value={exportSectionId}
                onChange={(e) => setExportSectionId(e.target.value)}
              >
                <option value="">All Active Sections (Entire Catalog)</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div className="pt-4 border-t border-slate-100 flex justify-end">
              <button
                onClick={executeExport}
                disabled={exporting}
                className="btn-primary min-w-[150px] flex items-center justify-center gap-2"
              >
                {exporting ? (
                  <>
                    <RefreshCw size={15} className="animate-spin" /> Exporting...
                  </>
                ) : (
                  <>
                    <Download size={15} /> Download Export File
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
