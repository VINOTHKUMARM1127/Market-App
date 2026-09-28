import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ScrollView, RefreshControl } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchStore, fetchServiceProvider } from '../../store/slices/authSlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { Hourglass, XCircle } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function PendingApprovalScreen({ status, rejectionReason, rejectionReasonType, entityType }) {
  const dispatch = useDispatch();
  const { profile } = useSelector((state) => state.auth);
  const [refreshing, setRefreshing] = useState(false);

  const labels = {
    store: 'Store',
    delivery_partner: 'Delivery Partner',
    service_provider: 'Service Provider',
  };
  const entityLabel = labels[entityType] || 'Account';

  const isPending = status === 'pending';
  const isRejected = status === 'rejected';



  async function handleLogout() {
    await supabase.auth.signOut();
  }

  async function onRefresh() {
    setRefreshing(true);
    try {
      if (profile?.id) {
        if (entityType === 'store') {
          await dispatch(fetchStore(profile.id));
        } else if (entityType === 'service_provider') {
          await dispatch(fetchServiceProvider(profile.id));
        }
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function handleDeleteRegistration() {
    Alert.alert(
      'Delete Registration?',
      'Are you sure you want to delete this registration and start over?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              setRefreshing(true);
              const { error } = await supabase.rpc('delete_pending_registration', {
                p_entity_type: entityType
              });
              if (error) throw error;

              // Refetch everything to trigger AppNavigator fallback to RoleSelect
              if (profile?.id) {
                dispatch(fetchStore(profile.id));
                dispatch(fetchServiceProvider(profile.id));
              }
            } catch (err) {
              Alert.alert('Error', err.message);
              setRefreshing(false);
            }
          }
        }
      ]
    );
  }



  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.brand} />}
    >
      <View style={styles.iconBox}>
        {isPending ? <Hourglass color={COLORS.textPrimary} size={64} /> : <XCircle color={COLORS.danger} size={64} />}
      </View>
      <Text style={styles.title}>
        {isPending
          ? `${entityLabel} Pending Approval`
          : `${entityLabel} Rejected`}
      </Text>
      <Text style={styles.subtitle}>
        {isPending
          ? 'Your registration is being reviewed by our team. Pull down to refresh and check status, or you will be notified once approved.'
          : 'Unfortunately your registration was not approved.'}
      </Text>

      {isRejected && rejectionReason && (
        <View style={styles.reasonBox}>
          <Text style={styles.reasonLabel}>Reason:</Text>
          <Text style={styles.reasonText}>{rejectionReason}</Text>
        </View>
      )}



      <AnimatedPressable
        style={styles.logoutButton}
        onPress={handleLogout}
      >
        <Text style={styles.logoutText}>Sign Out</Text>
      </AnimatedPressable>

      {(isPending || isRejected) && (
        <AnimatedPressable
          style={styles.deleteButton}
          onPress={handleDeleteRegistration}
        >
          <Text style={styles.deleteText}>Delete this registration</Text>
        </AnimatedPressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xxl,
  },
  iconBox: { marginBottom: 24, alignItems: 'center' },
  title: { ...FONTS.h1, fontSize: 22, textAlign: 'center', marginBottom: 12 },
  subtitle: {
    ...FONTS.regular,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },
  reasonBox: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.2)',
    width: '100%',
    marginBottom: 24,
  },
  reasonLabel: { ...FONTS.semibold, color: COLORS.danger, marginBottom: 4 },
  reasonText: { ...FONTS.regular, color: COLORS.textSecondary, lineHeight: 20 },
  reattachButton: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    paddingHorizontal: 32,
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
  },
  reattachText: { ...FONTS.semibold, color: COLORS.black, fontSize: 15 },
  logoutButton: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 8,
    width: '100%',
    alignItems: 'center',
  },
  logoutText: { ...FONTS.medium, color: COLORS.textSecondary },
  deleteButton: {
    paddingVertical: 12,
    marginTop: 16,
  },
  deleteText: { ...FONTS.medium, color: COLORS.danger, fontSize: 13 },
});
