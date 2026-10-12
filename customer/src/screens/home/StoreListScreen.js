import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor, selectActiveSectionId } from '../../store/slices/themeSlice';
import StoreCard from '../../components/StoreCard';
import { COLORS, SPACING, FONTS } from '../../constants/theme';

export default function StoreListScreen({ route, navigation }) {
  const { sectionId: paramSectionId } = route.params || {};
  const activeColor = useSelector(selectActiveColor);
  const activeSectionId = useSelector(selectActiveSectionId);
  const sectionId = paramSectionId || activeSectionId;
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetch() {
      let q = supabase.from('stores').select('*, section:sections(name, theme_color)').eq('status', 'approved');
      if (sectionId) q = q.eq('section_id', sectionId);
      const { data } = await q.order('name').limit(50);
      setStores(data || []);
      setLoading(false);
    }
    fetch();
  }, [sectionId]);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={activeColor} /></View>;

  return (
    <FlatList
      style={styles.container}
      data={stores}
      contentContainerStyle={{ padding: SPACING.lg }}
      keyExtractor={(item) => item.id}
      ListEmptyComponent={<Text style={styles.empty}>No stores available</Text>}
      renderItem={({ item }) => (
        <StoreCard store={item} onPress={() => navigation.navigate('StoreDetail', { storeId: item.id, name: item.name, sectionId: item.section_id })} />
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.bg },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
});
