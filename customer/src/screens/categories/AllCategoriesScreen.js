import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveSectionId, selectActiveColor } from '../../store/slices/themeSlice';
import SectionSwitcher from '../../components/SectionSwitcher';
import CategorySidebarItem from '../../components/CategorySidebarItem';
import SubcategoryTile from '../../components/SubcategoryTile';
import ProductCard from '../../components/ProductCard';
import { COLORS, SPACING, FONTS } from '../../constants/theme';

export default function AllCategoriesScreen({ route, navigation }) {
  const activeSectionId = useSelector(selectActiveSectionId);
  const activeColor = useSelector(selectActiveColor);
  const preselectCategoryId = route.params?.preselectCategoryId || null;

  const [topCategories, setTopCategories] = useState([]);
  const [subCategories, setSubCategories] = useState([]);
  const [directProducts, setDirectProducts] = useState([]); // Fallback when 0 subcategories
  
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingRight, setLoadingRight] = useState(false);

  useEffect(() => {
    if (activeSectionId) {
      fetchTopCategories();
    }
  }, [activeSectionId]);

  useEffect(() => {
    if (selectedCategoryId) {
      fetchRightContent(selectedCategoryId);
    }
  }, [selectedCategoryId]);

  async function fetchTopCategories() {
    setLoading(true);
    const { data } = await supabase
      .from('categories')
      .select('*')
      .eq('section_id', activeSectionId)
      .is('parent_id', null)
      .eq('is_active', true)
      .order('sort_order');
      
    const categories = data || [];
    setTopCategories(categories);
    if (preselectCategoryId && categories.find(c => c.id === preselectCategoryId)) {
      setSelectedCategoryId(preselectCategoryId);
    } else if (categories.length > 0) {
      setSelectedCategoryId(categories[0].id);
    } else {
      setSelectedCategoryId(null);
      setSubCategories([]);
      setDirectProducts([]);
    }
    setLoading(false);
  }

  async function fetchRightContent(categoryId) {
    setLoadingRight(true);
    
    // Check for subcategories first
    const { data: subs } = await supabase
      .from('categories')
      .select('*')
      .eq('parent_id', categoryId)
      .eq('is_active', true)
      .order('sort_order');
      
    if (subs && subs.length > 0) {
      setSubCategories(subs);
      setDirectProducts([]);
    } else {
      // Fallback: fetch direct products
      setSubCategories([]);
      const { data: prods } = await supabase
        .from('products')
        .select('*')
        .eq('category_id', categoryId)
        .eq('is_active', true)
        .order('name')
        .limit(20); // Just a quick preview for the fallback
      setDirectProducts(prods || []);
    }
    setLoadingRight(false);
  }

  const handleSubcategoryPress = (subcategory) => {
    navigation.navigate('ProductList', {
      title: subcategory.name,
      source: 'category',
      categoryId: subcategory.id,
      sectionId: activeSectionId,
    });
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={activeColor} /></View>;
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: activeColor }]}>
        <SectionSwitcher />
      </View>

      <View style={styles.content}>
        {/* Left Sidebar */}
        <View style={styles.sidebar}>
          <FlatList
            data={topCategories}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <CategorySidebarItem
                category={item}
                isActive={selectedCategoryId === item.id}
                onPress={(cat) => setSelectedCategoryId(cat.id)}
                themeColor={activeColor}
              />
            )}
          />
        </View>

        {/* Right Content */}
        <View style={styles.mainContent}>
          {loadingRight ? (
            <View style={styles.center}><ActivityIndicator size="large" color={activeColor} /></View>
          ) : subCategories.length > 0 ? (
            <FlatList
              data={subCategories}
              keyExtractor={(item) => item.id}
              numColumns={2}
              contentContainerStyle={styles.rightPadding}
              columnWrapperStyle={styles.rowWrapper}
              renderItem={({ item }) => (
                <View style={styles.gridItem}>
                  <SubcategoryTile 
                    category={item} 
                    onPress={handleSubcategoryPress} 
                    themeColor={activeColor}
                  />
                </View>
              )}
            />
          ) : (
            <FlatList
              data={directProducts}
              keyExtractor={(item) => item.id}
              numColumns={2}
              contentContainerStyle={styles.rightPadding}
              columnWrapperStyle={styles.rowWrapper}
              ListHeaderComponent={
                <View style={styles.fallbackHeader}>
                  <Text style={styles.fallbackTitle}>Products</Text>
                  <Text style={styles.fallbackDesc}>No subcategories yet</Text>
                </View>
              }
              ListEmptyComponent={<Text style={styles.empty}>No products available</Text>}
              renderItem={({ item }) => (
                <View style={styles.gridItem}>
                  <ProductCard
                    product={item}
                    themeColor={activeColor}
                    onPress={() => navigation.navigate('ProductDetail', { product: item, sectionId: activeSectionId, storeId: item.store_id || null, storeName: item.store_name || null })}
                  />
                </View>
              )}
            />
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    paddingTop: 48,
    paddingBottom: SPACING.md,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    zIndex: 10,
  },
  content: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    width: '28%',
    backgroundColor: COLORS.surface,
    borderRightWidth: 1,
    borderRightColor: COLORS.borderLight,
  },
  mainContent: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  rightPadding: {
    padding: SPACING.sm,
  },
  rowWrapper: {
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  gridItem: {
    width: '48%',
    marginBottom: SPACING.sm,
  },
  fallbackHeader: {
    marginBottom: SPACING.md,
    paddingHorizontal: SPACING.xs,
  },
  fallbackTitle: {
    ...FONTS.bold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  fallbackDesc: {
    ...FONTS.regular,
    fontSize: 12,
    color: COLORS.textMuted,
  },
  empty: {
    ...FONTS.caption,
    textAlign: 'center',
    padding: SPACING.xl,
  }
});
