import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useSelector } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import { BellOff } from 'lucide-react-native';
import supabase from '../../lib/supabase';
import RequireLogin from '../../components/RequireLogin';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function NotificationsScreen() {
  const { profile } = useSelector((state) => state.auth);
  const activeColor = useSelector(selectActiveColor);
  const [notifications, setNotifications] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  const fetchNotifications = useCallback(async () => {
    if (!profile) return;
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(50);
    setNotifications(data || []);
  }, [profile]);

  useFocusEffect(useCallback(() => { fetchNotifications(); }, [fetchNotifications]));

  async function markRead(id) {
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, is_read: true } : n));
  }

  return (
    <RequireLogin>
      <FlatList
        style={styles.container}
      data={notifications}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{ padding: SPACING.lg }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await fetchNotifications(); setRefreshing(false); }} tintColor={activeColor} />}
      ListEmptyComponent={
        <View style={styles.empty}>
          <BellOff size={48} color={COLORS.textMuted} />
          <Text style={styles.emptyTitle}>No notifications</Text>
        </View>
      }
      renderItem={({ item }) => (
        <TouchableOpacity
          style={[styles.card, !item.is_read && styles.unread]}
          onPress={() => markRead(item.id)}
          activeOpacity={0.7}
        >
          <View style={styles.cardTop}>
            <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
            {!item.is_read && <View style={[styles.dot, { backgroundColor: activeColor }]} />}
          </View>
          {item.body && <Text style={styles.body} numberOfLines={2}>{item.body}</Text>}
          <Text style={styles.time}>
            {new Date(item.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
          </Text>
        </TouchableOpacity>
      )}
    />
    </RequireLogin>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  card: { padding: SPACING.lg, backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, marginBottom: SPACING.sm },
  unread: { borderLeftWidth: 3, borderLeftColor: COLORS.brand },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...FONTS.semibold, fontSize: 14, flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  body: { ...FONTS.regular, color: COLORS.textSecondary, marginTop: 4, fontSize: 13 },
  time: { ...FONTS.small, marginTop: SPACING.sm },
  empty: { alignItems: 'center', paddingTop: 100 },
  emptyTitle: { ...FONTS.h3, marginTop: SPACING.xl },
});
