import React, { useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import RefreshButton from '../../components/RefreshButton';
import ScreenStatus from '../../components/ScreenStatus';
import { useSelector, useDispatch } from 'react-redux';
import { fetchCommission } from '../../store/slices/sellerSlice';
import { ArrowLeft } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { format } from 'date-fns';

export default function CommissionScreen({ navigation }) {
  const dispatch = useDispatch();
  const { store } = useSelector((state) => state.auth);
  const { commission, commissionLoading, errors } = useSelector((state) => state.seller);

  const refresh = useCallback(() => {
    if (store?.id) dispatch(fetchCommission(store.id));
  }, [dispatch, store?.id]);

  useFocusEffect(useCallback(() => {
    refresh();
  }, [refresh]));

  const error = errors.commission;

  const { agreement, totalCommission } = commission;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to dashboard"
          onPress={() => navigation.getState().index > 0 ? navigation.goBack() : navigation.navigate('SellerDashboard')} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <Text style={styles.title}>Commission Details</Text>
        <View style={styles.refresh}><RefreshButton loading={commissionLoading} onPress={refresh} /></View>
      </View>

      {error ? <ScreenStatus message={error} onRetry={refresh} /> : commissionLoading ? (
        <ScreenStatus loading message="Loading commission details…" />
      ) : <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={commissionLoading} onRefresh={refresh} tintColor={COLORS.brand} />}
      >
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Total recorded commission</Text>
          <Text style={styles.summaryValue}>₹{totalCommission.toLocaleString('en-IN')}</Text>
        </View>

        <Text style={styles.sectionTitle}>Current Agreement</Text>
        
        {agreement ? (
          <View style={styles.agreementCard}>
            <View style={styles.row}>
              <Text style={styles.label}>Rate</Text>
              <Text style={styles.value}>{agreement.structure === 'flat' ? `₹${Number(agreement.rate).toLocaleString('en-IN')}` : `${agreement.rate}%`}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.label}>Structure</Text>
              <Text style={styles.value}>{agreement.structure.replace(/_/g, ' ').toUpperCase()}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.label}>Effective From</Text>
              <Text style={styles.value}>{format(new Date(agreement.effective_from), 'dd MMM yyyy')}</Text>
            </View>
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No active commission agreement found.</Text>
          </View>
        )}

        <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>How it works</Text>
          <Text style={styles.infoText}>
            Commission is calculated from your active agreement when an order is placed. Contact support for questions about your rate or payouts.
          </Text>
        </View>
      </ScrollView>}
    </View>
  );
}

const styles = StyleSheet.create({
  refresh: { marginLeft: 'auto' },
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center',
    padding: SPACING.lg, 
  },
  backButton: { marginRight: SPACING.md, padding: SPACING.xs },
  backButtonText: { fontSize: 24, color: COLORS.textPrimary },
  title: { ...FONTS.h1, fontSize: 20 },
  scroll: { padding: SPACING.lg, gap: SPACING.lg },
  summaryCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.brand,
  },
  summaryLabel: { ...FONTS.medium, color: COLORS.textSecondary, marginBottom: 8 },
  summaryValue: { ...FONTS.bold, fontSize: 32, color: COLORS.brand },
  sectionTitle: { ...FONTS.h3, marginTop: SPACING.md },
  agreementCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { ...FONTS.regular, color: COLORS.textSecondary },
  value: { ...FONTS.semibold, fontSize: 15 },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: SPACING.md },
  emptyCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: 'dashed',
  },
  emptyText: { ...FONTS.regular, color: COLORS.textSecondary },
  infoBox: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    marginTop: SPACING.xl,
  },
  infoTitle: { ...FONTS.semibold, marginBottom: 8 },
  infoText: { ...FONTS.caption, lineHeight: 20 },
});
