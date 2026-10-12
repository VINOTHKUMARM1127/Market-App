import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { showAlert } from '../../lib/alert';
import { useSelector } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import { MapPin } from 'lucide-react-native';
import supabase from '../../lib/supabase';
import RequireLogin from '../../components/RequireLogin';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function AddressesScreen({ navigation }) {
  const { profile } = useSelector((state) => state.auth);
  const activeColor = useSelector(selectActiveColor);
  const [addresses, setAddresses] = useState([]);

  const fetchAddresses = useCallback(async () => {
    if (!profile) return;
    const { data } = await supabase
      .from('addresses')
      .select('*')
      .eq('user_id', profile.id)
      .order('is_default', { ascending: false });
    setAddresses(data || []);
  }, [profile]);

  useFocusEffect(useCallback(() => { fetchAddresses(); }, [fetchAddresses]));

  async function handleDelete(id) {
    showAlert('Delete Address', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await supabase.from('addresses').delete().eq('id', id);
          fetchAddresses();
        },
      },
    ]);
  }

  async function handleSetDefault(id) {
    // Set new default first — if this succeeds, the old one can be cleared safely
    await supabase.from('addresses').update({ is_default: true }).eq('id', id);
    await supabase.from('addresses').update({ is_default: false }).eq('user_id', profile.id).neq('id', id);
    fetchAddresses();
  }

  return (
    <RequireLogin>
      <View style={styles.container}>
      <FlatList
        data={addresses}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: SPACING.lg }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <MapPin size={50} color={COLORS.textMuted} />
            <Text style={styles.emptyTitle}>No addresses saved</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={[styles.card, item.is_default && { borderColor: activeColor }]}>
            <View style={styles.cardTop}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <MapPin size={16} color={COLORS.textPrimary} style={{ marginRight: 6 }} />
                <Text style={styles.label}>{item.label.toUpperCase()}</Text>
              </View>
              {item.is_default && (
                <View style={[styles.defaultBadge, { backgroundColor: activeColor + '20' }]}>
                  <Text style={[styles.defaultText, { color: activeColor }]}>Default</Text>
                </View>
              )}
            </View>
            <Text style={styles.addressText}>{item.address_text}</Text>
            <View style={styles.actions}>
              {!item.is_default && (
                <TouchableOpacity onPress={() => handleSetDefault(item.id)}>
                  <Text style={[styles.actionText, { color: activeColor }]}>Set Default</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => handleDelete(item.id)}>
                <Text style={[styles.actionText, { color: COLORS.danger }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      />

      <TouchableOpacity
        style={[styles.addBtn, { backgroundColor: activeColor }]}
        onPress={() => navigation.navigate('AddAddress')}
        activeOpacity={0.7}
      >
        <Text style={styles.addBtnText}>+ Add Address</Text>
      </TouchableOpacity>
      </View>
    </RequireLogin>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  card: { backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.lg, padding: SPACING.lg, marginBottom: SPACING.md, borderWidth: 2, borderColor: 'transparent' },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACING.sm },
  label: { ...FONTS.small, fontWeight: '700', color: COLORS.textMuted, letterSpacing: 1 },
  defaultBadge: { paddingHorizontal: SPACING.sm, paddingVertical: 2, borderRadius: RADIUS.full },
  defaultText: { ...FONTS.small, fontWeight: '700' },
  addressText: { ...FONTS.regular, color: COLORS.textSecondary, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: SPACING.xl, marginTop: SPACING.md },
  actionText: { ...FONTS.medium, fontSize: 13 },
  addBtn: { margin: SPACING.lg, paddingVertical: 14, borderRadius: RADIUS.md, alignItems: 'center' },
  addBtnText: { ...FONTS.semibold, color: COLORS.white, fontSize: 15 },
  empty: { alignItems: 'center', paddingTop: 80 },
  emptyTitle: { ...FONTS.h3, marginTop: SPACING.xl },
});
