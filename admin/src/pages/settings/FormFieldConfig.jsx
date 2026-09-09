import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { SkeletonTable, EmptyState } from '../../components/ui/States';
import { FileText, GripVertical, ToggleLeft, ToggleRight, Loader2 } from 'lucide-react';

/** Dynamic form field config editor — rule 4.6. Admin-configurable fields for mobile app forms. */
export default function FormFieldConfig() {
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const [forms, setForms] = useState([]);
  const [activeForm, setActiveForm] = useState('');
  const [saving, setSaving] = useState({});

  useEffect(() => { fetch(); }, []);

  async function fetch() {
    setLoading(true);
    const { data } = await supabase.from('form_field_config').select('*').order('form_name').order('sort_order');
    setFields(data || []);
    const uniqueForms = [...new Set((data || []).map((f) => f.form_name))];
    setForms(uniqueForms);
    if (uniqueForms.length > 0 && !activeForm) setActiveForm(uniqueForms[0]);
    setLoading(false);
  }

  async function toggleField(field, key) {
    setSaving((p) => ({ ...p, [field.id]: true }));
    await supabase.from('form_field_config').update({ [key]: !field[key] }).eq('id', field.id);
    setFields((prev) => prev.map((f) => f.id === field.id ? { ...f, [key]: !f[key] } : f));
    setSaving((p) => ({ ...p, [field.id]: false }));
  }

  const activeFields = fields.filter((f) => f.form_name === activeForm);

  if (loading) return <SkeletonTable columns={8} rows={5} />;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Form Field Configuration</h1>
        <p className="text-sm text-slate-500 mt-1">Configure which fields are mandatory/visible on customer and provider app forms — no code deploy needed</p>
      </div>

      <div className="flex gap-2 flex-wrap">
        {forms.map((f) => (
          <button key={f} onClick={() => setActiveForm(f)} className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${activeForm === f ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
            {f.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      <div className="glass-card overflow-hidden">
        {activeFields.length === 0 ? <EmptyState icon={FileText} title="No fields configured" /> : (
          <table className="data-table">
            <thead><tr><th></th><th>Field</th><th>Label</th><th>Type</th><th>Mandatory</th><th>Visible</th><th>Order</th></tr></thead>
            <tbody>
              {activeFields.map((f) => (
                <tr key={f.id}>
                  <td><GripVertical size={14} className="text-gray-600 cursor-grab" /></td>
                  <td className="text-sm font-mono text-slate-600">{f.field_name}</td>
                  <td className="text-sm text-slate-700">{f.field_label}</td>
                  <td className="text-xs text-slate-500 capitalize">{f.field_type}</td>
                  <td>
                    <button onClick={() => toggleField(f, 'is_mandatory')} className="btn-ghost btn-sm p-1">
                      {f.is_mandatory ? <ToggleRight size={20} className="text-brand-400" /> : <ToggleLeft size={20} className="text-slate-500" />}
                    </button>
                  </td>
                  <td>
                    <button onClick={() => toggleField(f, 'is_visible')} className="btn-ghost btn-sm p-1">
                      {f.is_visible ? <ToggleRight size={20} className="text-success-400" /> : <ToggleLeft size={20} className="text-slate-500" />}
                    </button>
                  </td>
                  <td className="text-xs text-slate-500">#{f.sort_order}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}


