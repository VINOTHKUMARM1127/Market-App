import { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import supabase from './supabase';

export function useLiveList(table, column, owner, refresh) {
  useFocusEffect(useCallback(() => {
    if (!owner) return;
    let timer;
    const reload = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 350);
    };
    refresh();
    const channel = supabase.channel(table + '-' + owner)
      .on('postgres_changes', { event: '*', schema: 'public', table,
        filter: column + '=eq.' + owner }, reload)
      .subscribe(status => { if (status === 'SUBSCRIBED') reload(); });
    // A reassignment may make the updated row invisible under the provider's RLS policy.
    const fallback = setInterval(reload, 60000);
    return () => {
      clearTimeout(timer);
      clearInterval(fallback);
      supabase.removeChannel(channel);
    };
  }, [table, column, owner, refresh]));
}
