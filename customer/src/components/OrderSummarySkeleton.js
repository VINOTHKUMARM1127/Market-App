import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React from 'react';
import { View, Text } from 'react-native';
import { SPACING } from '../constants/theme';
import { SkeletonLine, SkeletonRows } from './Skeleton';

export default function OrderSummarySkeleton({ layout, totalLabel }) {
  useCustomerLanguage();
  return (
    <>
      <View style={layout.itemsList}>
        <SkeletonRows count={2} renderRow={() => (
          <View style={layout.itemRow}>
            <View style={{ flex: 1, paddingRight: SPACING.md }}>
              <SkeletonLine width="71%" />
              <SkeletonLine width="30%" height={8} lineHeight={16} />
            </View>
            <SkeletonLine width={49} />
          </View>
        )} />
      </View>
      <View style={layout.totalsArea}>
        <View style={layout.totalRow}><Text style={layout.totalLabel}>{translate("Subtotal")}</Text><SkeletonLine width={50} /></View>
        <View style={layout.totalRow}><Text style={layout.totalLabel}>{translate("Delivery Fee")}</Text><SkeletonLine width={50} /></View>
        <View style={layout.divider} />
        <View style={layout.totalRow}>
          <Text style={layout.grandLabel}>{totalLabel}</Text>
          <SkeletonLine width={69} height={16} lineHeight={24} />
        </View>
      </View>
    </>
  );
}
