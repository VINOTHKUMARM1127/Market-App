import React, { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import supabase from '../../lib/supabase';
import { COLORS } from '../../constants/theme';

export default function CategoryScreen({ route, navigation }) {
  useEffect(() => {
    let cancelled = false;
    async function resolveAndNavigate() {
      const params = route.params || {};
      const categoryId = params.categoryId || params.id;
      let name = params.name;
      let sectionId = params.sectionId;

      if (categoryId && (!name || !sectionId)) {
        try {
          const { data } = await supabase
            .from('categories')
            .select('name, section_id')
            .eq('id', categoryId)
            .maybeSingle();
          if (data && !cancelled) {
            name = name || data.name;
            sectionId = sectionId || data.section_id;
          }
        } catch (e) {
          console.error('Error resolving category link:', e);
        }
      }

      if (!cancelled) {
        navigation.replace('ProductList', {
          title: name || 'Products',
          source: 'category',
          categoryId,
          sectionId,
        });
      }
    }

    resolveAndNavigate();
    return () => { cancelled = true; };
  }, [route.params]);

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg, justifyContent: 'center', alignItems: 'center' }}>
      <ActivityIndicator size="small" color={COLORS.brand || '#1c823e'} />
    </View>
  );
}
