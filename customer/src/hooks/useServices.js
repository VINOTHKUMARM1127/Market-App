import { useEffect, useState } from 'react';
import { readPages } from '../lib/pages';
import { serviceTree } from '../lib/services';
import supabase from '../lib/supabase';

export function useServices(sectionId) {
  const [attempt, retry] = useState(0);
  const [state, set] = useState(null);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const categories = await readPages(() => {
          const q = supabase.from('categories').select('*', { count: 'exact' })
            .eq('item_type', 'service').eq('is_active', true).order('sort_order').order('id');
          return sectionId ? q.eq('section_id', sectionId) : q;
        });
        const ids = [...new Set(categories.map(c => c.section_id))];
        const products = ids.length ? await readPages(() => supabase.from('products')
          .select('id,name,category_id,section_id,is_active', { count: 'exact' })
          .eq('is_active', true).in('section_id', ids).order('name').order('id')) : [];
        if (active) set({ sectionId, attempt, ...serviceTree(categories, products) });
      } catch {
        if (active) set({ sectionId, attempt, error: true });
      }
    }
    load();
    return () => { active = false; };
  }, [sectionId, attempt]);
  return [state?.attempt === attempt && state.sectionId === sectionId ? state : null, () => retry(n => n + 1)];
}
