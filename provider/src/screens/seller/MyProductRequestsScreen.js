import React, { useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, Image } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import RefreshButton from '../../components/RefreshButton';
import ScreenStatus from '../../components/ScreenStatus';
import { useSelector, useDispatch } from 'react-redux';
import { fetchProductRequests } from '../../store/slices/sellerSlice';
import { ArrowLeft, Package, Clock, CheckCircle, XCircle } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { format } from 'date-fns';

export default function MyProductRequestsScreen({ navigation }) {
  const dispatch = useDispatch();
  const { store } = useSelector((state) => state.auth);
  const { productRequests, productRequestsLoading, errors } = useSelector((state) => state.seller);

  const refresh = useCallback(() => {
    if (store?.id) dispatch(fetchProductRequests(store.id));
  }, [dispatch, store?.id]);

  useFocusEffect(useCallback(() => {
    refresh();
  }, [refresh]));

  const error = errors.productRequests;

  const renderItem = ({ item }) => {
    const isApproved = item.status === 'approved';
    const isRejected = item.status === 'rejected';
    const isPending = item.status === 'pending';
    const imageUrl = item.images?.[0];

    return (
      <View style={[styles.card, isRejected && styles.cardRejected]}>
        <View style={styles.cardHeader}>
          <View style={styles.productInfo}>
            {imageUrl ? (
              <Image source={{ uri: imageUrl }} style={styles.image} />
            ) : (
              <View style={[styles.image, styles.imagePlaceholder]}>
                <Package color={COLORS.textMuted} size={20} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
              <Text style={styles.date}>{format(new Date(item.created_at), 'dd MMM yyyy')}</Text>
            </View>
          </View>
          
          <View style={[
            styles.badge, 
            isApproved && styles.badgeApproved,
            isRejected && styles.badgeRejected,
            isPending && styles.badgePending
          ]}>
            {isApproved && <CheckCircle size={12} color={COLORS.success} />}
            {isRejected && <XCircle size={12} color={COLORS.danger} />}
            {isPending && <Clock size={12} color={COLORS.warning} />}
            <Text style={[
              styles.badgeText,
              isApproved && styles.badgeTextApproved,
              isRejected && styles.badgeTextRejected,
              isPending && styles.badgeTextPending
            ]}>
              {item.status.toUpperCase()}
            </Text>
          </View>
        </View>

        {item.description && (
          <Text style={styles.description} numberOfLines={2}>{item.description}</Text>
        )}

        {isRejected && item.rejection_reason && (
          <View style={styles.rejectionBox}>
            <Text style={styles.rejectionLabel}>Reason:</Text>
            <Text style={styles.rejectionText}>{item.rejection_reason}</Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to inventory"
          onPress={() => navigation.getState().index > 0 ? navigation.goBack() : navigation.navigate('Inventory')} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <Text style={styles.title}>My Requests</Text>
        <View style={styles.refresh}><RefreshButton loading={productRequestsLoading} onPress={refresh} /></View>
      </View>

      <FlatList
        ListHeaderComponent={error ? <ScreenStatus message={error} onRetry={refresh} /> : null}
        data={productRequests}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={productRequestsLoading} onRefresh={refresh} tintColor={COLORS.brand} />}
        ListEmptyComponent={
          productRequestsLoading ? <ScreenStatus loading message="Loading product requests…" /> : !error && (
            <View style={styles.empty}>
              <Package color={COLORS.textMuted} size={48} style={styles.emptyIcon} />
              <Text style={styles.emptyTitle}>No requests yet</Text>
              <Text style={styles.emptyText}>Products you request will appear here while they are reviewed.</Text>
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
  header: { flexDirection: 'row', alignItems: 'center', padding: SPACING.lg },
  backButton: { marginRight: SPACING.md, padding: SPACING.xs },
  title: { ...FONTS.h1, fontSize: 20 },
  list: { padding: SPACING.lg, paddingBottom: 100, gap: SPACING.md },
  card: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardRejected: {
    borderColor: COLORS.danger + '30',
    backgroundColor: COLORS.surface,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.sm,
  },
  productInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: SPACING.md,
  },
  image: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.sm,
    marginRight: SPACING.md,
  },
  imagePlaceholder: {
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  name: { ...FONTS.medium, color: COLORS.textPrimary, fontSize: 15, marginBottom: 2 },
  date: { ...FONTS.caption, fontSize: 12 },
  description: {
    ...FONTS.regular,
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginTop: SPACING.xs,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    gap: 4,
  },
  badgePending: { backgroundColor: COLORS.warning + '15', borderColor: COLORS.warning + '40' },
  badgeApproved: { backgroundColor: COLORS.success + '15', borderColor: COLORS.success + '40' },
  badgeRejected: { backgroundColor: COLORS.danger + '15', borderColor: COLORS.danger + '40' },
  badgeText: { ...FONTS.bold, fontSize: 10 },
  badgeTextPending: { color: COLORS.warning },
  badgeTextApproved: { color: COLORS.success },
  badgeTextRejected: { color: COLORS.danger },
  rejectionBox: {
    marginTop: SPACING.md,
    padding: SPACING.sm,
    backgroundColor: COLORS.danger + '10',
    borderRadius: RADIUS.sm,
  },
  rejectionLabel: { ...FONTS.medium, color: COLORS.danger, fontSize: 12, marginBottom: 2 },
  rejectionText: { ...FONTS.regular, color: COLORS.danger, fontSize: 13 },
  empty: { alignItems: 'center', padding: SPACING.xxxl, marginTop: 40 },
  emptyIcon: { marginBottom: 16 },
  emptyTitle: { ...FONTS.h3, marginBottom: 8 },
  emptyText: { ...FONTS.regular, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 20 },
});
