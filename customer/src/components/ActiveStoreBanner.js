import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { X } from 'lucide-react-native';
import { showAlert } from '../lib/alert';
import { useDispatch, useSelector } from 'react-redux';
import { selectActiveStore, resetToAdminStore } from '../store/slices/storeContextSlice';
import { selectCartCount } from '../store/slices/cartSlice';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';

export default function ActiveStoreBanner() {
  useCustomerLanguage();
  const dispatch = useDispatch();
  const activeStore = useSelector(selectActiveStore);
  const cartCount = useSelector(selectCartCount);
  
  const [isHovered, setIsHovered] = useState(false);

  if (!activeStore || activeStore.isAdminStore) {
    return null;
  }

  const handleClose = () => {
    if (!cartCount) {
      dispatch(resetToAdminStore());
      return;
    }
    showAlert(translate("Change store?"), translate("Your current cart items may be removed if you switch stores."), [
      { text: translate("Cancel"), style: 'cancel' },
      { text: translate("Change Store"), style: 'destructive', onPress: () => dispatch(resetToAdminStore()) },
    ]);
  };

  return (
    <View style={styles.storeBanner}>
      <Text style={styles.storeBannerText}>{translate("Shopping from:")} {activeStore.name}</Text>
      <TouchableOpacity
        accessibilityLabel={translate("Close store")}
        accessibilityRole="button"
        onPress={handleClose}
        style={[
          styles.closeButton,
          isHovered && Platform.OS === 'web' && styles.closeButtonHover
        ]}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        activeOpacity={0.7}
      >
        <X size={16} color={COLORS.textSecondary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  storeBanner: {
    backgroundColor: COLORS.surfaceLighter,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    borderBottomWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center', // Center content
    position: 'relative', // For absolute positioning of close button if needed, or we can use flex
  },
  storeBannerText: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  closeButton: {
    position: 'absolute',
    right: SPACING.lg,
    padding: 4,
    borderRadius: RADIUS.full,
    backgroundColor: 'transparent',
  },
  closeButtonHover: {
    backgroundColor: COLORS.borderLight,
  }
});
