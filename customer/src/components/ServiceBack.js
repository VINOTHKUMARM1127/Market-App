import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React from 'react';
import { BackHandler, Text, TouchableOpacity } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { backFromService } from '../lib/services';
import { COLORS, SPACING } from '../constants/theme';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';

export default function ServiceBack({ root = false }) {
  useCustomerLanguage();
  const navigation = useNavigation();
  const { showDesktopHeader } = useResponsiveLayout();
  const direct = navigation.getState().index === 0;
  useFocusEffect(React.useCallback(() => {
    if (!direct) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      backFromService(navigation, root);
      return true;
    });
    return () => listener.remove();
  }, [navigation, root, direct]));
  if (!showDesktopHeader && !direct) return null;
  return <TouchableOpacity accessibilityRole="button" onPress={() => backFromService(navigation, root)}
    style={{ padding: SPACING.md, alignSelf: 'flex-start' }}>
    <Text style={{ color: COLORS.service, fontWeight: '700' }}>{translate("‹ Back")}</Text>
  </TouchableOpacity>;
}
