import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, Alert } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { Bell, ArrowLeft } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { format } from 'date-fns';

export default function NotificationsScreen({ navigation }) {
  const { profile } = useSelector((state) => state.auth);
  
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (profile?.id) {
      loadNotifications();
    }
  }, [profile?.id]);

  async function loadNotifications() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(50);
        
      if (error) throw error;
      setNotifications(data || []);
      
      // Mark as read in the background
      const unreadIds = (data || []).filter(n => !n.is_read).map(n => n.id);
      if (unreadIds.length > 0) {
        supabase
          .from('notifications')
          .update({ is_read: true })
          .in('id', unreadIds)
          .then(({ error: updateError }) => {
            if (updateError) console.warn('Failed to mark notifications as read', updateError);
          });
      }
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setLoading(false);
    }
  }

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
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
      </View>

      <FlatList
        data={notifications}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadNotifications} tintColor={COLORS.brand} />}
        ListEmptyComponent={
          loading ? null : (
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
