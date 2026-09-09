import { useState } from 'react';
import supabase from '../../lib/supabase';
import { useToast } from '../../components/ui/Toast';
import { Pencil, Trash2, Check, X, Plus, ToggleLeft, ToggleRight, Loader2, Star } from 'lucide-react';

export default function ProductVariantsManager({ productId, initialVariants = [], onUpdate }) {
  const toast = useToast();
  const [variants, setVariants] = useState(
    [...initialVariants].sort((a, b) => a.sort_order - b.sort_order)
  );
  const [editingId, setEditingId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ label: '', price: '', mrp: '', sort_order: 0 });
  const [saving, setSaving] = useState(false);

  function openAdd() {
    setForm({ label: '', price: '', mrp: '', sort_order: variants.length });
    setAdding(true);
    setEditingId(null);
  }

  function openEdit(v) {
    setForm({ label: v.label, price: v.price, mrp: v.mrp || '', sort_order: v.sort_order || 0 });
    setEditingId(v.id);
    setAdding(false);
  }

  function cancel() {
    setAdding(false);
    setEditingId(null);
  }

  async function saveVariant() {
    if (!form.label || !form.price) return toast.error('Label and Price are required');
    setSaving(true);
    try {
      const priceNum = parseFloat(form.price);
      let mrpNum = form.mrp ? parseFloat(form.mrp) : null;
      if (mrpNum === null) mrpNum = parseFloat((priceNum * 1.3).toFixed(2));

      const payload = {
        product_id: productId,
        label: form.label,
        price: priceNum,
        mrp: mrpNum,
        sort_order: parseInt(form.sort_order) || 0,
      };

      if (adding) {
        // If it's the first variant, make it default
        payload.is_default = variants.length === 0;
        const { data, error } = await supabase.from('product_variants').insert(payload).select().single();
        if (error) throw error;
        setVariants([...variants, data].sort((a, b) => a.sort_order - b.sort_order));
        toast.success('Variant added');
      } else {
        const { data, error } = await supabase.from('product_variants').update(payload).eq('id', editingId).select().single();
        if (error) throw error;
        setVariants(variants.map(v => v.id === editingId ? data : v).sort((a, b) => a.sort_order - b.sort_order));
        toast.success('Variant updated');
      }
      cancel();
      onUpdate();
    } catch (err) {
      toast.error(err.message || 'Failed to save variant');
    } finally {
      setSaving(false);
    }
  }

  async function deleteVariant(id) {
    if (variants.length === 1) return toast.error('Cannot delete the last variant');
    if (!confirm('Delete this variant?')) return;
    
    const isDefault = variants.find(v => v.id === id)?.is_default;
    const { error } = await supabase.from('product_variants').delete().eq('id', id);
    if (error) {
      if (error.message?.includes('violates foreign key')) {
        toast.error('Variant has existing orders. Deactivate it instead.');
      } else {
        toast.error('Failed to delete variant');
      }
      return;
    }
    
    let nextVariants = variants.filter(v => v.id !== id);
    if (isDefault && nextVariants.length > 0) {
      const nextActive = nextVariants.find(v => v.is_active) || nextVariants[0];
      await supabase.from('product_variants').update({ is_default: true }).eq('id', nextActive.id);
      nextVariants = nextVariants.map(v => ({ ...v, is_default: v.id === nextActive.id }));
    }
    
    setVariants(nextVariants);
    toast.success('Variant deleted');
    onUpdate();
  }

  async function toggleActive(v) {
    const willDeactivate = v.is_active;
    const { error } = await supabase.from('product_variants').update({ is_active: !v.is_active }).eq('id', v.id);
    if (error) return toast.error('Failed to toggle status');
    
    let nextVariants = variants.map(item => item.id === v.id ? { ...item, is_active: !v.is_active } : item);
    
    if (willDeactivate && v.is_default) {
      const nextActive = nextVariants.find(item => item.is_active && item.id !== v.id);
      if (nextActive) {
        await supabase.from('product_variants').update({ is_default: false }).eq('product_id', productId);
        await supabase.from('product_variants').update({ is_default: true }).eq('id', nextActive.id);
        nextVariants = nextVariants.map(item => ({ ...item, is_default: item.id === nextActive.id }));
        toast.success(`Promoted ${nextActive.label} to default`);
      }
    }
    
    setVariants(nextVariants);
    onUpdate();
  }

  async function setAsDefault(v) {
    if (v.is_default) return;
    // Unset all, set this one
    await supabase.from('product_variants').update({ is_default: false }).eq('product_id', productId);
    await supabase.from('product_variants').update({ is_default: true }).eq('id', v.id);
    setVariants(variants.map(item => ({ ...item, is_default: item.id === v.id })));
    toast.success(`${v.label} is now the default variant`);
    onUpdate();
  }

  return (
    <div className="mt-6 border-t border-slate-200 pt-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-slate-800">Product Variants (Sizes / Packs)</h3>
        {!adding && <button type="button" onClick={openAdd} className="btn-secondary btn-sm"><Plus size={14} /> Add Variant</button>}
      </div>

      <div className="space-y-2">
        {variants.map(v => (
          <div key={v.id} className={`flex items-center justify-between p-3 rounded-lg border ${v.is_default ? 'border-brand-300 bg-brand-50' : 'border-slate-200 bg-slate-50'}`}>
            {editingId === v.id ? (
              <div className="flex-1 grid grid-cols-4 gap-2 mr-4">
                <input className="input" placeholder="Label (e.g. 500g)" value={form.label} onChange={e => setForm({ ...form, label: e.target.value })} />
                <input className="input" type="number" placeholder="Price" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} />
                <input className="input" type="number" placeholder="MRP" value={form.mrp} onChange={e => setForm({ ...form, mrp: e.target.value })} />
                <input className="input" type="number" placeholder="Sort Order" value={form.sort_order} onChange={e => setForm({ ...form, sort_order: e.target.value })} />
              </div>
            ) : (
              <div className="flex-1 flex items-center gap-4">
                <span className="font-medium text-slate-800 w-24">{v.label}</span>
                <span className="text-slate-600 w-20">₹{v.price}</span>
                <span className="text-slate-400 line-through text-sm w-16">{v.mrp ? `₹${v.mrp}` : ''}</span>
                {v.is_default && <span className="bg-brand-100 text-brand-700 text-xs px-2 py-0.5 rounded font-medium flex items-center gap-1"><Star size={10} fill="currentColor" /> Default</span>}
                {!v.is_active && <span className="bg-slate-200 text-slate-600 text-xs px-2 py-0.5 rounded font-medium">Inactive</span>}
              </div>
            )}

            <div className="flex items-center gap-1">
              {editingId === v.id ? (
                <>
                  <button type="button" onClick={saveVariant} disabled={saving} className="btn-primary btn-sm"><Check size={14} /></button>
                  <button type="button" onClick={cancel} className="btn-secondary btn-sm"><X size={14} /></button>
                </>
              ) : (
                <>
                  {!v.is_default && v.is_active && <button type="button" onClick={() => setAsDefault(v)} className="btn-ghost btn-sm p-1 text-slate-400 hover:text-brand-600" title="Set as default"><Star size={16} /></button>}
                  <button type="button" onClick={() => toggleActive(v)} className="btn-ghost btn-sm p-1" title={v.is_active ? 'Deactivate' : 'Activate'}>
                    {v.is_active ? <ToggleRight size={18} className="text-success-400" /> : <ToggleLeft size={18} className="text-slate-500" />}
                  </button>
                  <button type="button" onClick={() => openEdit(v)} className="btn-ghost btn-sm p-1"><Pencil size={14} /></button>
                  <button type="button" onClick={() => deleteVariant(v.id)} className="btn-ghost btn-sm p-1 text-danger-400"><Trash2 size={14} /></button>
                </>
              )}
            </div>
          </div>
        ))}

        {adding && (
          <div className="flex items-center justify-between p-3 rounded-lg border border-brand-200 bg-white shadow-sm">
            <div className="flex-1 grid grid-cols-4 gap-2 mr-4">
              <input className="input" placeholder="Label (e.g. 500g)" value={form.label} onChange={e => setForm({ ...form, label: e.target.value })} />
              <input className="input" type="number" placeholder="Price" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} />
              <input className="input" type="number" placeholder="MRP" value={form.mrp} onChange={e => setForm({ ...form, mrp: e.target.value })} />
              <input className="input" type="number" placeholder="Sort Order" value={form.sort_order} onChange={e => setForm({ ...form, sort_order: e.target.value })} />
            </div>
            <div className="flex items-center gap-1">
              <button type="button" onClick={saveVariant} disabled={saving} className="btn-primary btn-sm"><Check size={14} /></button>
              <button type="button" onClick={cancel} className="btn-secondary btn-sm"><X size={14} /></button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
