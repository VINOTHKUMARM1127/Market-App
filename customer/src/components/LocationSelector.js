import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { MapPin, ChevronDown } from 'lucide-react-native';
import supabase from '../lib/supabase';
import useRequireAuth from '../hooks/useRequireAuth';
import { COLORS, FONTS } from '../constants/theme';

export default function LocationSelector({ style }) {
  const navigation = useNavigation();
  const requireAuth = useRequireAuth();
  const { profile } = useSelector((state) => state.auth);
  const [locationText, setLocationText] = useState('Home, Anna Nagar');

  const fetchDefaultAddress = useCallback(async () => {
    if (!profile?.id) {
      setLocationText('Home, Anna Nagar');
      return;
    }

    try {
      const { data, error } = await supabase
        .from('addresses')
        .select('label, address, is_default')
        .eq('user_id', profile.id)
        .order('is_default', { ascending: false })
        .limit(1);

      if (error || !data || data.length === 0) {
        setLocationText('Home, Anna Nagar');
        return;
      }

      const addr = data[0];
      const label = addr.label ? addr.label.charAt(0).toUpperCase() + addr.label.slice(1) : 'Home';

      // Extract a short readable area name from address string (e.g. "Anna Nagar" or first 2 parts)
      let area = '';
      if (addr.address) {
        const parts = addr.address.split(',').map((p) => p.trim()).filter(Boolean);
        if (parts.length > 1) {
          area = parts[1] || parts[0];
        } else if (parts.length === 1) {
          area = parts[0];
        }
      }

      if (area && area.length > 20) {
        area = area.substring(0, 18) + '...';
      }

      setLocationText(area ? `${label}, ${area}` : `${label}`);
    } catch {
      setLocationText('Home, Anna Nagar');
    }
  }, [profile?.id]);

  useEffect(() => {
    fetchDefaultAddress();
  }, [fetchDefaultAddress]);

  const handlePress = () => {
    requireAuth('Sign in to manage your delivery addresses.', null, () => {
      navigation.navigate('ProfileTab', { screen: 'Addresses' });
    });
  };

  return (
    <TouchableOpacity
      style={[styles.container, style]}
      onPress={handlePress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`Delivery location: ${locationText}`}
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
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  pinIcon: {
    marginRight: 4,
  },
  locationText: {
    ...FONTS.semibold,
    fontSize: 12,
    color: '#65736B',
    maxWidth: 180,
  },
  chevronIcon: {
    marginLeft: 3,
  },
});
