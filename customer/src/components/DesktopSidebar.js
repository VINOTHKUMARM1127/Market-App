import React, { useEffect } from 'react';
import { View, StyleSheet, Platform, ScrollView } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { COLORS, SPACING } from '../constants/theme';
import DesktopPlatformSwitcher from './DesktopPlatformSwitcher';
import DesktopCategorySidebar from './DesktopCategorySidebar';
import supabase from '../lib/supabase';
import { selectActiveSectionId, selectActiveColor } from '../store/slices/themeSlice';

export default function DesktopSidebar({ navigation, currentCategoryId }) {
  const dispatch = useDispatch();
  const activeSectionId = useSelector(selectActiveSectionId);
  const activeColor = useSelector(selectActiveColor);
  const [categories, setCategories] = React.useState([]);

  useEffect(() => {
    async function fetchCategories() {
      if (!activeSectionId) return;
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .eq('section_id', activeSectionId)
        .is('parent_id', null)
        .eq('is_active', true)
        .order('sort_order');
      
      if (!error && data) {
        setCategories(data);
      }
    }
    fetchCategories();
  }, [activeSectionId]);

  const handleCategoryPress = (category) => {
    if (navigation && navigation.current) {
      // Navigate using the NavigationContainer ref to ProductList
      navigation.current.navigate('Main', {
        screen: 'HomeTab',
        params: {
          screen: 'ProductList',
          params: { 
            title: category.name,
            source: 'category',
            categoryId: category.id, 
            sectionId: activeSectionId
          }
        }
      });
    }
  };

  return (
    <View style={styles.sidebar}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <DesktopPlatformSwitcher />
        <View style={styles.divider} />
        <DesktopCategorySidebar 
          categories={categories} 
          activeColor={activeColor} 
          onCategoryPress={handleCategoryPress}
          currentCategoryId={currentCategoryId}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    width: 260,
    backgroundColor: COLORS.white,
    borderRightWidth: 1,
    borderRightColor: COLORS.border,
    ...(Platform.OS === 'web' ? {
      position: 'sticky',
      top: 0,
      height: '100vh',
      maxHeight: 'calc(100vh - 72px)', // Assuming header is around 72px tall
      overflowY: 'auto',
    } : {
      height: '100%',
    })
  },
  scrollContent: {
    paddingBottom: SPACING.xl,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginHorizontal: SPACING.md,
    marginVertical: SPACING.sm,
  }
});
