import { useState, useEffect } from 'react';
import supabase from '../../lib/supabase';
import { SkeletonTable } from '../../components/ui/States';
import { Palette, Loader2 } from 'lucide-react';

export default function ThemeSettings() {
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState({});

  useEffect(() => {
    supabase.from('sections').select('*').order('sort_order').then(({ data }) => {
      setSections(data || []);
      setLoading(false);
    });
  }, []);

  async function updateSection(id, updates) {
    setSaving((p) => ({ ...p, [id]: true }));
    await supabase.from('sections').update(updates).eq('id', id);
    setSections((prev) => prev.map((s) => s.id === id ? { ...s, ...updates } : s));
    setSaving((p) => ({ ...p, [id]: false }));
  }

  if (loading) return <SkeletonTable columns={5} rows={5} />;

  return (
    <div className="space-y-6 animate-fade-in">
      <h1 className="text-xl font-bold text-slate-800">Theme Settings</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {sections.map((s) => (
          <div key={s.id} className="glass-card p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: s.theme_color + '20' }}>
                <Palette size={20} style={{ color: s.theme_color }} />
              </div>
              <h3 className="text-sm font-semibold text-slate-800">{s.name}</h3>
            </div>
            <div>
              <label className="input-label">Theme Color</label>
              <div className="flex items-center gap-3">
                <input type="color" value={s.theme_color} onChange={(e) => updateSection(s.id, { theme_color: e.target.value })} className="w-10 h-10 rounded-lg cursor-pointer bg-transparent border-none" />
                <input className="input flex-1 font-mono" value={s.theme_color} onChange={(e) => updateSection(s.id, { theme_color: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="input-label">Icon Name</label>
              <input className="input" value={s.icon || ''} onChange={(e) => updateSection(s.id, { icon: e.target.value })} placeholder="lucide icon name" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}


