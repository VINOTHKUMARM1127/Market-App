import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import React, { useRef, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useSelector } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import { BellOff } from 'lucide-react-native';
import supabase from '../../lib/supabase';
import RequireLogin from '../../components/RequireLogin';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function NotificationsScreen() {
  useCustomerLanguage();
  const { profile } = useSelector((state) => state.auth);
  const activeColor = useSelector(selectActiveColor);
  const [more, setMore] = useState(false);
  const cursor = React.useRef(null);
  const serial = React.useRef(0);
  const [paging, setPaging] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loadedFor, setLoadedFor] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const request = useRef(0);
  const userId = profile?.id;
  const [refreshing, setRefreshing] = useState(false);

  const fetchNotifications = useCallback(async (append) => {
    if (!userId) return;
    const requestId = ++request.current;
    setLoadError(null);
    try {
      const seq = ++serial.current;
      const after = append === true ? cursor.current : null;
      setPaging(true);
      let query = supabase.from('notifications').select('*').eq('user_id', userId)
        .order('created_at', { ascending: false }).order('id', { ascending: false });
      if (after) query = query.or('created_at.lt.' + after.created_at +
        ',and(created_at.eq.' + after.created_at + ',id.lt.' + after.id + ')');
      const { data: page, error } = await query.limit(51);
      if (seq !== serial.current) return;
      setPaging(false);
      const data = page?.slice(0, 50);
      if (!error) {
        cursor.current = data[data.length - 1];
        setMore(page.length > 50);
      }
      if (error) throw error;
      if (requestId === request.current) {
        setNotifications(previous => after ? [...previous, ...data] : data);
        setLoadedFor(userId);
      }
    } catch {
      setPaging(false);
      if (requestId === request.current) setLoadError({ userId });
    }
  }, [userId]);

  useFocusEffect(useCallback(() => {
    fetchNotifications();
    return () => { request.current += 1; };
  }, [fetchNotifications]));

  const failed = loadError?.userId === userId;
  const initialLoading = Boolean(userId && loadedFor !== userId && !failed);
  const errorBanner = failed && (
    <TouchableOpacity accessibilityRole="button" onPress={fetchNotifications}>
      <Text accessibilityRole="alert" style={{ color: COLORS.danger, marginBottom: SPACING.md }}>{translate("Could not load notifications. Tap to retry.")} </Text>
    </TouchableOpacity>
  );

  async function markRead(id) {
    const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id).eq('user_id',userId).select('id').single();
    if (error) return setLoadError({ userId });
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, is_read: true } : n));
  }

  return (
    <RequireLogin>
      <FlatList
        ListFooterComponent={more && !paging ? <TouchableOpacity accessibilityRole="button" onPress={() => fetchNotifications(true)}>
          <Text style={{ color: COLORS.brand, padding: 16, textAlign: 'center' }}>{translate("Load older notifications")}</Text>
        </TouchableOpacity> : null}
        style={styles.container}
      data={loadedFor === userId ? notifications : []}
        ListHeaderComponent={errorBanner || null}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{ padding: SPACING.lg }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await fetchNotifications(); setRefreshing(false); }} tintColor={activeColor} />}
      ListEmptyComponent={initialLoading ? (
          <SkeletonRegion label={translate("Loading notifications")}>
            <SkeletonRows count={3} renderRow={() => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <SkeletonLine width="61%" />
                <SkeletonBlock style={styles.dot} radius={4} />
              </View>
              <SkeletonLine width="84%" height={9} style={{ marginTop: 4 }} />
              <SkeletonLine width="29%" height={8} lineHeight={16} style={{ marginTop: SPACING.sm }} />
            </View>
            )} />
          </SkeletonRegion>
        ) : failed ? null :
        <View style={styles.empty}>
          <BellOff size={48} color={COLORS.textMuted} />
          <Text style={styles.emptyTitle}>{translate("No notifications")}</Text>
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
