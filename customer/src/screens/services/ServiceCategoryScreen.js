import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveSectionId, selectActiveColor } from '../../store/slices/themeSlice';
import ServiceTile from '../../components/ServiceTile';
import { COLORS, SPACING, FONTS } from '../../constants/theme';

/**
 * Rule 4.5: image tiles from categories.image_url (Services section).
 *
 * Post-migration-024: `service_categories` was merged into `categories`,
 * so this now reads `categories` filtered to the active (Services) section —
 * without the section filter this would also pull in grocery/meat/clothing
 * categories, since they all now live in the same table.
 */
export default function ServiceCategoryScreen({ navigation }) {
  const sectionId = useSelector(selectActiveSectionId);
  const activeColor = useSelector(selectActiveColor);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetch() {
      let query = supabase
        .from('categories')
        .select('*')
        .eq('is_active', true)
        .order('sort_order');
      if (sectionId) {
        query = query.eq('section_id', sectionId);
      }
      const { data } = await query;
      setServices(data || []);
      setLoading(false);
    }
    fetch();
  }, [sectionId]);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={activeColor} /></View>;

  return (
    <FlatList
      style={styles.container}
      data={services}
      numColumns={2}
      contentContainerStyle={{ padding: SPACING.md }}
      keyExtractor={(item) => item.id}
      ListEmptyComponent={<Text style={styles.empty}>No services available</Text>}
      renderItem={({ item }) => (
        <ServiceTile
          service={item}
          onPress={() => navigation.navigate('ServiceRequest', { service: item })}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.bg },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
});
