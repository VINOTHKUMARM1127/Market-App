import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React, { useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSelector } from 'react-redux';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { MapPin, ChevronDown } from 'lucide-react-native';
import supabase from '../lib/supabase';
import useRequireAuth from '../hooks/useRequireAuth';
import { COLORS, FONTS } from '../constants/theme';

export default function LocationSelector({ style }) {
  useCustomerLanguage();
  const navigation = useNavigation();
  const requireAuth = useRequireAuth();
  const { profile } = useSelector((state) => state.auth);
  const profileId = profile?.id;
  const [savedAddress, setSavedAddress] = useState(null);
  const address = profileId && savedAddress?.profileId === profileId ? savedAddress.address : null;
  const label = address?.label;
  const formattedLabel = label ? label[0].toUpperCase() + label.slice(1) : translate("Home");
  const parts = address?.address_text?.split(',').map(part => part.trim()).filter(Boolean) ?? [];
  const area = parts[1] || parts[0];
  const locationText = address
    ? [formattedLabel, area].filter(Boolean).join(', ')
    : translate('Choose delivery address');

  useFocusEffect(useCallback(() => {
    if (!profileId) return;
    let active = true;
    async function loadAddress() {
      const { data, error } = await supabase
        .from('addresses')
        .select('label, address_text')
        .eq('user_id', profileId)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (active && !error) setSavedAddress({ profileId, address: data });
    }
    loadAddress().catch(() => {});
    return () => { active = false; };
  }, [profileId]));

  const handlePress = () => {
    requireAuth(translate("Sign in to manage your delivery addresses."), null, () => {
      navigation.navigate('ProfileTab', { screen: 'Addresses' });
    });
  };

  return (
    <TouchableOpacity
      style={[styles.container, style]}
      onPress={handlePress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={translate("Delivery location: {0}", [locationText])}
    >
      <MapPin size={13} color="#07843D" strokeWidth={2.4} style={styles.pinIcon} />
      <Text style={styles.locationText} numberOfLines={1}>
        {locationText}
      </Text>
      <ChevronDown size={13} color="#65736B" strokeWidth={2.2} style={styles.chevronIcon} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  pinIcon: {
    marginRight: 4,
  },
  locationText: {
    ...FONTS.semibold,
    fontSize: 12,
    color: '#65736B',
    flexShrink: 1,
    minWidth: 0,
  },
  chevronIcon: {
    marginLeft: 3,
  },
});
