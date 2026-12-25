import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Search } from 'lucide-react-native';
import supabase from '../../lib/supabase';
import { fetchSections, selectSections, setActiveSection } from '../../store/slices/themeSlice';
import DesktopFooter from '../../components/DesktopFooter';
import CategoryTile, { CategoryTileSkeleton } from '../../components/CategoryTile';
import { SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';

import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { COLORS, FONTS } from '../../constants/theme';

export default function AllCategoriesScreen({ navigation }) {
  useCustomerLanguage();
  const dispatch = useDispatch();
  const sections = useSelector(selectSections);
  const catalogLoading = useSelector((state) => state.theme.loading);
  const insets = useSafeAreaInsets();
  const { actualContainerWidth, showDesktopHeader, width, pagePadding, showFooter } = useResponsiveLayout();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const scrollRef = useRef(null);
  const anchors = useRef({});
  const sectionStart = useRef(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    async function load() {
      try {
        const { data, error } = await supabase.from('categories')
          .select('id, name, image_url, section_id, item_type')
          .is('parent_id', null).eq('is_active', true).order('sort_order')
          .abortSignal(controller.signal);
        if (error) throw error;
        if (active) setResult({ attempt, categories: data || [] });
      } catch {
        if (active) setResult({ attempt, error: true });
      } finally {
        clearTimeout(timeout);
      }
    }
    load();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);

  function retry() {
    if (!sections.length) dispatch(fetchSections());
    setAttempt((value) => value + 1);
  }

  const loading = (catalogLoading && sections.length === 0) || result?.attempt !== attempt;
  const blocks = sections.map((section) => ({
    section,
    categories: (result?.categories || []).filter((category) => category.section_id === section.id),
  })).filter((block) => block.categories.length > 0);

  const cols = width >= 1180 ? 7 : width >= 1024 ? 6 : width >= 768 ? 5 : width >= 360 ? 4 : 3;
  const gap = width >= 768 ? 16 : 8;
  const tileWidth = Math.floor((actualContainerWidth - pagePadding * 2 - gap * (cols - 1)) / cols);

  function open(category, section) {
    dispatch(setActiveSection(section.id));
    if (category.item_type === 'service') {
      navigation.navigate('ServiceSubcategories', { categoryId: category.id, sectionId: section.id, title: category.name });
    } else {
      navigation.navigate('ProductList', { categoryId: category.id });
    }
  }

  return (
    <View style={styles.container}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{
          paddingTop: showDesktopHeader ? 22 : insets.top + 12,
          paddingBottom: showFooter ? 0 : 24,
          paddingHorizontal: pagePadding,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, showDesktopHeader && styles.titleWide]}>{translate("Categories")}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={translate("Search products")} style={styles.search}
            onPress={() => navigation.navigate('HomeTab', { screen: 'Search' })}>
            <Search size={21} color={COLORS.brandDark} />
          </TouchableOpacity>
        </View>

        {loading ? (
          <View>
            <Text accessibilityRole="header" style={styles.departmentsTitle}>{translate("Explore departments")}</Text>
            <SkeletonRegion label={translate("Loading departments")}>
              <View style={[styles.departments, { flexDirection: 'row', overflow: 'hidden' }]}>
                <SkeletonRows count={Math.ceil((actualContainerWidth - 2 * pagePadding) / 122)} renderRow={() => (
                  <CategoryTileSkeleton width={112} featured />
                )} />
              </View>
            </SkeletonRegion>
            <View style={styles.block}>
              <View style={styles.blockHeader}>
                <SkeletonLine width={144} height={14} />
              </View>
              <SkeletonRegion label={translate("Loading categories")}>
                <View style={[styles.grid, { gap, rowGap: gap + 8 }]}>
                  <SkeletonRows count={cols * 2} renderRow={() => <CategoryTileSkeleton width={tileWidth} />} />
                </View>
              </SkeletonRegion>
            </View>
          </View>
        ) : result?.error || !sections.length ? (
          <View style={styles.loading}>
            <Text accessibilityRole="alert" style={styles.message}>{translate("Could not load categories. Check your connection.")}</Text>
            <TouchableOpacity accessibilityRole="button" style={styles.retry} onPress={retry}>
              <Text style={styles.retryText}>{translate("Try again")}</Text>
            </TouchableOpacity>
          </View>
        ) : !blocks.length ? (
          <Text style={styles.message}>{translate("There are no categories to browse yet.")}</Text>
        ) : (
          <View onLayout={(event) => { sectionStart.current = event.nativeEvent.layout.y; }}>
            <Text accessibilityRole="header" style={styles.departmentsTitle}>{translate("Explore departments")}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.departments}>
              {blocks.map(({ section, categories }, index) => (
                <CategoryTile
                  key={section.id} name={section.name} imageUrl={section.image_url || categories[0].image_url}
                  index={index} width={112} featured
                  onPress={() => scrollRef.current?.scrollTo({ y: sectionStart.current + (anchors.current[section.id] || 0), animated: true })}
                />
              ))}
            </ScrollView>
            {blocks.map(({ section, categories }) => (
              <View key={section.id} style={styles.block}
                onLayout={(event) => { anchors.current[section.id] = event.nativeEvent.layout.y; }}>
                <View style={styles.blockHeader}>
                  <Text accessibilityRole="header" style={styles.blockTitle}>{section.name}</Text>
                </View>
                <View style={[styles.grid, { gap, rowGap: gap + 8 }]}>
                  {categories.map((category, index) => (
                    <CategoryTile key={category.id} name={category.name} imageUrl={category.image_url}
                      index={index} width={tileWidth} onPress={() => open(category, section)} />
                  ))}
                </View>
              </View>
            ))}
          </View>
        )}
        {showFooter && <View style={{ marginHorizontal: -pagePadding, marginTop: 32 }}><DesktopFooter /></View>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.surface },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 18 },
  title: { ...FONTS.h1, fontSize: 29, color: COLORS.textPrimary },
  titleWide: { fontSize: 38, lineHeight: 46 },
  search: { width: 44, height: 44, borderRadius: 15, backgroundColor: '#EDF5ED', alignItems: 'center', justifyContent: 'center' },
  loading: { marginTop: 32, alignSelf: 'center', alignItems: 'center' },
  message: { ...FONTS.medium, color: COLORS.textSecondary, textAlign: 'center', marginVertical: 16 },
  retry: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, backgroundColor: COLORS.brandDark },
  retryText: { ...FONTS.semibold, color: COLORS.white },
  departmentsTitle: { ...FONTS.bold, fontSize: 17, color: COLORS.textPrimary, marginBottom: 12 },
  departments: { gap: 10, paddingBottom: 12 },
  block: { marginTop: 24 },
  blockHeader: { borderTopWidth: 1, borderColor: COLORS.borderLight, paddingTop: 17, marginBottom: 14 },
  blockTitle: { ...FONTS.bold, fontSize: 20, color: COLORS.textPrimary },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
});
