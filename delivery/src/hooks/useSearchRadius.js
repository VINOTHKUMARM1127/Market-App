import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import supabase from '../lib/supabase';

export default function useSearchRadius(saved) {
  const [max, setMax] = useState(null);
  const [radius, setRadius] = useState(10);
  const [attempt, retry] = useState(0);
  const [failed, setFailed] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    setMax(null);
    setFailed(false);
    async function load() {
      try {
        const { data, error } = await supabase.from('app_settings').select('value')
          .eq('key', 'max_delivery_radius_km').single();
        if (!active) return;
        const limit = Number(data?.value);
        if (error || !Number.isFinite(limit) || limit <= 0) throw new Error();
        setRadius(Math.min(Number(saved) > 0 ? Number(saved) : 10, limit));
        setMax(limit);
      } catch { if (active) setFailed(true); }
    }
    load();
    return () => { active = false; setMax(null); };
  }, [saved, attempt]));
  return { max, radius: max == null ? 0 : radius, setRadius, failed, reload: () => retry(n => n + 1) };
}
