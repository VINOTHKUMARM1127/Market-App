import React, { useEffect, useState, useRef } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator, TouchableOpacity, Platform } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveSectionId, selectActiveColor, selectActiveSection } from '../../store/slices/themeSlice';
import { selectActiveStore } from '../../store/slices/storeContextSlice';
import { fetchCatalogProducts } from '../../lib/productHelpers';
import SectionSwitcher from '../../components/SectionSwitcher';
import CategorySidebarItem from '../../components/CategorySidebarItem';
import SubcategoryTile from '../../components/SubcategoryTile';
import ProductCard from '../../components/ProductCard';
import { COLORS, SPACING, FONTS } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

export default function AllCategoriesScreen({ route, navigation }) {
  const activeSectionId = useSelector(selectActiveSectionId);
  const activeSection = useSelector(selectActiveSection);
  const activeColor = useSelector(selectActiveColor);
  const activeStore = useSelector(selectActiveStore);
  const { showDesktopHeader, showDesktopSidebar, numColumns, actualContainerWidth, desktopCardWidth, isWeb, isDesktop, isTablet } = useResponsiveLayout();
  const preselectCategoryId = route.params?.preselectCategoryId || null;

  const [topCategories, setTopCategories] = useState([]);
  const [subCategories, setSubCategories] = useState([]);
  const [directProducts, setDirectProducts] = useState([]); // Fallback when 0 subcategories
  
  const [dataSectionId, setDataSectionId] = useState(null);
  
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [loading, setLoading] = useState(true);

  // Explicit responsive sidebar widths: Web: 240px; Mobile: 85px
  const sidebarWidth = (isWeb && (isDesktop || isTablet)) ? 240 : 85;
  const leftSidebarWidth = showDesktopSidebar ? 0 : sidebarWidth;
  const contentWidth = actualContainerWidth - leftSidebarWidth;
  const CARD_WIDTH = (isWeb && (isDesktop || isTablet)) ? desktopCardWidth : (contentWidth - SPACING.sm * 2 - SPACING.md * (numColumns - 1)) / numColumns;
  const [loadingRight, setLoadingRight] = useState(false);
  
  const requestIdRef = useRef(0);

  const [error, setError] = useState(null);

  useEffect(() => {
    if (activeSectionId) {
      // Clear old data immediately
      setDataSectionId(activeSectionId);
      setTopCategories([]);
      setSubCategories([]);
      setDirectProducts([]);
      setSelectedCategoryId(null);
      setError(null);
      fetchTopCategories();
    }
  }, [activeSectionId]);

  useEffect(() => {
    if (selectedCategoryId) {
      fetchRightContent(selectedCategoryId);
    }
  }, [selectedCategoryId]);

  useEffect(() => {
    if (preselectCategoryId && topCategories.length > 0) {
      const match = topCategories.find((c) => c.id === preselectCategoryId);
      if (match && match.id !== selectedCategoryId) {
        setSelectedCategoryId(match.id);
      }
    }
  }, [preselectCategoryId, topCategories]);

  async function fetchTopCategories() {
    const currentRequestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    const { data, error: fetchErr } = await supabase
      .from('categories')
      .select('*')
      .eq('section_id', activeSectionId)
      .is('parent_id', null)
      .eq('is_active', true)
      .order('sort_order');
      
    if (currentRequestId !== requestIdRef.current) return;
    
    if (fetchErr) {
      setError('Failed to load categories. Please try again.');
      setLoading(false);
      return;
    }
    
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
    const currentRequestId = ++requestIdRef.current;
    setLoadingRight(true);
    setError(null);
    
    // Check for subcategories first
    const { data: subs, error: subsErr } = await supabase
      .from('categories')
      .select('*')
      .eq('parent_id', categoryId)
      .eq('is_active', true)
      .order('sort_order');
      
    if (currentRequestId !== requestIdRef.current) return;
      
    if (subsErr) {
      setError('Failed to load subcategories. Please try again.');
      setLoadingRight(false);
      return;
    }
      
    if (subs && subs.length > 0) {
      setSubCategories(subs);
      setDirectProducts([]);
    } else {
      // Fallback: fetch direct products
      setSubCategories([]);
      try {
        const prods = await fetchCatalogProducts({
          storeContext: activeStore,
          categoryId,
          limit: 20,
        });
        if (currentRequestId !== requestIdRef.current) return;
        setDirectProducts(prods || []);
      } catch (_err) {
        console.error('Load products error:', _err);
        if (currentRequestId !== requestIdRef.current) return;
        setError('Failed to load products. Please try again.');
      }
    }
    setLoadingRight(false);
  }

  const selectedCategory = topCategories.find((c) => c.id === selectedCategoryId);

  const handleSubcategoryPress = (subcategory) => {
    if (subcategory.isAllTile) {
      navigation.navigate('ProductList', {
        title: `All ${selectedCategory?.name || 'Products'}`,
        source: 'category',
        categoryId: selectedCategory?.id,
        sectionId: activeSectionId,
      });
      return;
    }
    navigation.navigate('ProductList', {
      title: subcategory.name,
      source: 'category',
      categoryId: subcategory.id,
      sectionId: activeSectionId,
    });
  };

  const rightPaneItems = React.useMemo(() => {
    if (!subCategories || subCategories.length === 0) return [];
    if (!selectedCategory) return subCategories;
    return [
      {
        id: `__all__${selectedCategory.id}`,
        name: selectedCategory.name,
        isAllTile: true,
      },
      ...subCategories,
    ];
  }, [subCategories, selectedCategory]);

  if (loading || dataSectionId !== activeSectionId) {
    return <View style={styles.center}><ActivityIndicator size="large" color={activeColor} /></View>;
  }

  if (error && topCategories.length === 0) {
    return (
      <View style={[styles.center, { padding: SPACING.xl }]}>
        <Text style={[styles.fallbackTitle, { marginBottom: SPACING.md, textAlign: 'center' }]}>{error}</Text>
        <TouchableOpacity 
          style={{ backgroundColor: activeColor, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, borderRadius: 8 }}
          onPress={fetchTopCategories}
        >
          <Text style={{ color: COLORS.white, ...FONTS.medium }}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      {!showDesktopHeader && (
        <View style={[styles.header, { backgroundColor: activeColor }]}>
          <SectionSwitcher />
        </View>
      )}

      <View style={styles.content}>
        {/* Left Sidebar (Hidden on Desktop since global sidebar exists) */}
        {!showDesktopSidebar && (
          <View style={styles.sidebar}>
          <FlatList
            data={topCategories}
            keyExtractor={(item) => item.id}
            initialNumToRender={8}
            maxToRenderPerBatch={6}
            windowSize={5}
            removeClippedSubviews={true}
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
        )}

        {/* Right Content */}
        <View style={styles.mainContent}>
          {loadingRight ? (
            <View style={styles.center}><ActivityIndicator size="large" color={activeColor} /></View>
          ) : subCategories.length > 0 ? (
            <FlatList
              data={rightPaneItems}
              keyExtractor={(item) => item.id}
              initialNumToRender={10}
              maxToRenderPerBatch={8}
              windowSize={5}
              removeClippedSubviews={true}
              key={`grid-cat-${numColumns}`}
              numColumns={numColumns}
              contentContainerStyle={styles.rightPadding}
              columnWrapperStyle={styles.rowWrapper}
              renderItem={({ item }) => (
                <View style={[styles.gridItem, { width: CARD_WIDTH }]}>
                  <SubcategoryTile 
                    category={item} 
                    isAllTile={item.isAllTile}
                    sectionIcon={activeSection?.icon}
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
              initialNumToRender={8}
              maxToRenderPerBatch={6}
              windowSize={5}
              removeClippedSubviews={true}
              getItemLayout={(data, index) => ({
                length: 280,
                offset: 280 * Math.floor(index / 2),
                index,
              })}
              key={`grid-prod-${numColumns}`}
              numColumns={numColumns}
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
                <View style={[styles.gridItem, { width: CARD_WIDTH }]}>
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
    backgroundColor: COLORS.surface,
    borderRightWidth: 1,
    borderRightColor: COLORS.borderLight,
    ...(Platform.OS === 'web' ? { width: 240 } : { width: 85 }),
  },
  mainContent: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  rightPadding: {
    padding: SPACING.sm,
  },
  rowWrapper: {
    justifyContent: 'flex-start',
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  gridItem: {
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
