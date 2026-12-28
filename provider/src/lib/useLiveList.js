import { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import supabase from './supabase';

let subscriptionId = 0;

export function useLiveList(table, column, owner, refresh) {
  useFocusEffect(useCallback(() => {
    if (!owner) return;
    let active = true;
    let timer;
    const reload = () => {
      if (!active) return;
      clearTimeout(timer);
      timer = setTimeout(refresh, 350);
    };
    refresh();
    // Each focus session owns its channel while earlier sessions unsubscribe.
    const topic = `provider:${table}:${owner}:${Date.now()}:${++subscriptionId}`;
    const channel = supabase.channel(topic)
      .on('postgres_changes', { event: '*', schema: 'public', table,
        filter: column + '=eq.' + owner }, reload)
      .subscribe(status => { if (status === 'SUBSCRIBED') reload(); });
    // A reassignment may make the updated row invisible under the provider's RLS policy.
    const fallback = setInterval(reload, 60000);
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(fallback);
      supabase.removeChannel(channel);
    };
  }, [table, column, owner, refresh]));
}
