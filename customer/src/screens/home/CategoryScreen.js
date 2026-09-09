import React, { useEffect } from 'react';
import { View } from 'react-native';
import { COLORS } from '../../constants/theme';

export default function CategoryScreen({ route, navigation }) {
  useEffect(() => {
    navigation.replace('ProductList', {
      title: route.params.name,
      source: 'category',
      categoryId: route.params.categoryId,
      sectionId: route.params.sectionId,
    });
  }, []);

  return <View style={{ flex: 1, backgroundColor: COLORS.bg }} />;
}
