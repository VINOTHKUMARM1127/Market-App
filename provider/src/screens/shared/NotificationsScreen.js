import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { useFocusEffect } from '@react-navigation/native';
import { withTimeout } from '../../lib/fetchWithTimeout';
import RefreshButton from '../../components/RefreshButton';
import ScreenStatus from '../../components/ScreenStatus';
import { Bell, ArrowLeft } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { format } from 'date-fns';

export default function NotificationsScreen({ navigation }) {
  const userId = useSelector((state) => state.auth.user?.id);
  
  const [more, setMore] = useState(false);
  const cursor = React.useRef(null);
  const serial = React.useRef(0);
  const [paging, setPaging] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState(null);

  const loadNotifications = useCallback(async (append) => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const seq = ++serial.current;
      const after = append === true ? cursor.current : null;
      setPaging(true);
      let query = supabase.from('notifications').select('*').eq('user_id', userId)
        .order('created_at', { ascending: false }).order('id', { ascending: false });
      if (after) query = query.or('created_at.lt.' + after.created_at +
        ',and(created_at.eq.' + after.created_at + ',id.lt.' + after.id + ')');
      const { data: page, error } = await withTimeout(query.limit(51));
      if (seq !== serial.current) return;
      setPaging(false);
      const data = page?.slice(0, 50);
      if (!error) {
        cursor.current = data[data.length - 1];
        setMore(page.length > 50);
      }
      if (error) throw error;
      setNotifications(previous => after ? [...previous, ...data] : data);

      const unreadIds = (data || []).filter((notification) => !notification.is_read).map((notification) => notification.id);
      if (unreadIds.length > 0) {
        const { error } = await withTimeout(supabase.from('notifications')
          .update({ is_read: true }).eq('user_id', userId).in('id', unreadIds));
        if (error) throw error;
      }
    } catch (error) {
      setPaging(false);
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useFocusEffect(useCallback(() => {
    loadNotifications();
  }, [loadNotifications]));

  const renderItem = ({ item }) => (
    <View style={[styles.card, !item.is_read && styles.cardUnread]}>
      <View style={styles.cardHeader}>
        <Text style={[styles.title, !item.is_read && styles.titleUnread]}>{item.title}</Text>
        <Text style={styles.date}>{format(new Date(item.created_at), 'dd MMM, hh:mm a')}</Text>
      </View>
      <Text style={styles.message}>{item.body || item.message}</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to profile"
          onPress={() => navigation.getState().index > 0 ? navigation.goBack() : navigation.navigate('Profile')} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={styles.refresh}><RefreshButton loading={loading} onPress={loadNotifications} /></View>
      </View>

      <FlatList
        ListFooterComponent={more && !paging ? <TouchableOpacity accessibilityRole="button" onPress={() => loadNotifications(true)}>
          <Text style={{ color: COLORS.brand, padding: 16, textAlign: 'center' }}>Load older notifications</Text>
        </TouchableOpacity> : null}
        ListHeaderComponent={error ? <ScreenStatus message={error} onRetry={loadNotifications} /> : null}
        data={notifications}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadNotifications} tintColor={COLORS.brand} />}
        ListEmptyComponent={
          loading ? <ScreenStatus loading message="Loading notifications…" /> : !error && (
            <View style={styles.emptyContainer}>
              <Bell color={COLORS.textMuted} size={48} style={styles.emptyIcon} />
              <Text style={styles.emptyTitle}>No notifications</Text>
              <Text style={styles.emptyDesc}>You're all caught up!</Text>
            </View>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  refresh: { marginLeft: 'auto' },
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { flexDirection: 'row', alignItems: 'center', padding: SPACING.lg, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  backButton: { marginRight: SPACING.md, padding: SPACING.xs },
  backButtonText: { fontSize: 24, color: COLORS.textPrimary },
  headerTitle: { ...FONTS.h1, fontSize: 20 },
  list: { padding: SPACING.lg, paddingBottom: 100, gap: SPACING.sm },
  card: { backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.border },
  cardUnread: { backgroundColor: COLORS.surface, borderColor: COLORS.brand + '50', borderLeftWidth: 4, borderLeftColor: COLORS.brand },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { ...FONTS.medium, fontSize: 15, flex: 1, marginRight: 8 },
  titleUnread: { ...FONTS.semibold, color: COLORS.brand },
  date: { ...FONTS.caption, fontSize: 11 },
  message: { ...FONTS.regular, color: COLORS.textSecondary, lineHeight: 20 },
  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xxxl, marginTop: 40 },
  emptyIcon: { marginBottom: 16 },
  emptyTitle: { ...FONTS.h3, marginBottom: 8 },
  emptyDesc: { ...FONTS.regular, color: COLORS.textSecondary },
});
