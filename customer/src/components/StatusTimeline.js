import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { XCircle } from 'lucide-react-native';
import { COLORS, SPACING, FONTS } from '../constants/theme';

import { SkeletonBlock, SkeletonLine, SkeletonRows } from './Skeleton';

const STATUS_STEPS = ['pending', 'confirmed', 'processing', 'ready', 'out_for_delivery', 'delivered'];
const STATUS_MAP = {
  pending: { color: '#f59e0b', label: 'Pending' },
  confirmed: { color: '#3b82f6', label: 'Confirmed' },
  processing: { color: '#8b5cf6', label: 'Processing' },
  ready: { color: '#06b6d4', label: 'Ready' },
  out_for_delivery: { color: '#f97316', label: 'Out for Delivery' },
  delivered: { color: '#22c55e', label: 'Delivered' },
  cancelled: { color: '#ef4444', label: 'Cancelled' },
};

export default function StatusTimeline({ history, currentStatus }) {
  useCustomerLanguage();
  const steps = STATUS_STEPS;
  const currentIndex = steps.indexOf(currentStatus);

  if (currentStatus === 'cancelled') {
    return (
      <View style={styles.cancelled}>
        <XCircle size={18} color={COLORS.danger} style={{ marginRight: 6 }} />
        <Text style={styles.cancelledText}>{translate("Order Cancelled")}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {steps.map((step, index) => {
        const info = STATUS_MAP[step];
        const isCompleted = index <= currentIndex;
        const isCurrent = index === currentIndex;
        const historyEntry = history?.find((h) => h.status === step);

        return (
          <View key={step} style={styles.step}>
            <View style={styles.dotLine}>
              <View
                style={[
                  styles.dot,
                  isCompleted && { backgroundColor: info.color },
                  isCurrent && styles.currentDot,
                ]}
              />
              {index < steps.length - 1 && (
                <View
                  style={[
                    styles.line,
                    isCompleted && index < currentIndex && { backgroundColor: info.color },
                  ]}
                />
              )}
            </View>
            <View style={styles.stepContent}>
              <Text style={[styles.stepLabel, isCompleted && { color: COLORS.textPrimary }]}>
                {translate(info.label)}
              </Text>
              {historyEntry && (
                <Text style={styles.stepTime}>
                  {new Date(historyEntry.created_at).toLocaleString('en-IN', {
                    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                  })}
                </Text>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function StatusTimelineSkeleton() {
  return (
    <View style={styles.container}>
      <SkeletonRows count={STATUS_STEPS.length} renderRow={(index) => (
        <View style={styles.step}>
          <View style={styles.dotLine}>
            <SkeletonBlock width={12} height={12} radius={6} />
            {index < STATUS_STEPS.length - 1 && <View style={styles.line} />}
          </View>
          <View style={styles.stepContent}><SkeletonLine width={110 - (index % 3) * 15} /></View>
        </View>
      )} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: SPACING.md,
  },
  step: {
    flexDirection: 'row',
    minHeight: 48,
  },
  dotLine: {
    alignItems: 'center',
    width: 30,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceLighter,
    borderWidth: 2,
    borderColor: COLORS.border,
  },
  currentDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 3,
    borderColor: COLORS.white,
  },
  line: {
    width: 2,
    flex: 1,
    backgroundColor: COLORS.surfaceLighter,
    marginVertical: 2,
  },
  stepContent: {
    flex: 1,
    paddingLeft: SPACING.md,
    paddingBottom: SPACING.md,
  },
  stepLabel: {
    ...FONTS.medium,
    color: COLORS.textMuted,
  },
  stepTime: {
    ...FONTS.small,
    marginTop: 2,
  },
  cancelled: {
    padding: SPACING.lg,
    backgroundColor: 'rgba(239,68,68,0.1)',
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelledText: {
    ...FONTS.semibold,
    color: COLORS.danger,
  },
});
