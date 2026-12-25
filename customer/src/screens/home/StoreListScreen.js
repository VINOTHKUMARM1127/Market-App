import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor, selectActiveSectionId } from '../../store/slices/themeSlice';
import StoreCard, { StoreListSkeleton } from '../../components/StoreCard';
import { COLORS, SPACING, FONTS } from '../../constants/theme';

export default function StoreListScreen({ route, navigation }) {
  useCustomerLanguage();
  const { sectionId: paramSectionId } = route.params || {};
  const activeColor = useSelector(selectActiveColor);
  const activeSectionId = useSelector(selectActiveSectionId);
  const sectionId = paramSectionId || activeSectionId;
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const current = result && result.sectionId === sectionId && result.attempt === attempt ? result : null;

  useEffect(() => {
    let active = true;
    async function fetch() {
      let q = supabase.from('stores').select('*, section:sections(name, theme_color)').eq('status', 'approved');
      if (sectionId) q = q.eq('section_id', sectionId);
      try {
        const { data, error } = await q.order('name').limit(50);
        if (active) setResult({ sectionId, attempt, stores: data || [], error: Boolean(error) });
      } catch {
        if (active) setResult({ sectionId, attempt, stores: [], error: true });
      }
    }
    fetch();
    return () => { active = false; };
  }, [sectionId, attempt]);

  if (!current) return <View style={styles.container}><StoreListSkeleton /></View>;
  if (current.error) return (
    <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(attempt + 1)}>
      <Text accessibilityRole="alert" style={[styles.empty, { color: activeColor }]}>{translate("Could not load stores. Tap to retry.")}</Text>
    </TouchableOpacity>
  );

  return (
    <FlatList
      style={styles.container}
      data={current.stores}
      contentContainerStyle={{ padding: SPACING.lg }}
      keyExtractor={(item) => item.id}
      ListEmptyComponent={<Text style={styles.empty}>{translate("No stores available")}</Text>}
      renderItem={({ item }) => (
        <StoreCard store={item} onPress={() => navigation.navigate('StoreDetail', { storeId: item.id, name: item.name, sectionId: item.section_id })} />
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
});
