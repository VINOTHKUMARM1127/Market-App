import React, { useEffect, useRef, useState, useMemo } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import supabase from '../../lib/supabase';
import { selectGroups, selectSections, setActiveSection } from '../../store/slices/themeSlice';
import DesktopFooter from '../../components/DesktopFooter';
import GradientScreen from '../../components/GradientScreen';
import CategoryTile from '../../components/CategoryTile';
import { getCategoryIcon } from '../../lib/categoryIcons';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { COLORS, SPACING, FONTS } from '../../constants/theme';

/**
 * Shop by Category — every L1 (section) as its own block, followed by its L2 cards (categories with parent_id = null).
 * All data is read from Supabase (sections via Redux/get_catalog_tree, L2 via one categories query), so admin edits show up live.
 * L2 tap -> product listing (L3 sidebar + L4 products). Services L2 -> existing service request flow.
 */
export default function AllCategoriesScreen({ navigation }) {
  const dispatch = useDispatch();
  const groups = useSelector(selectGroups);
  const sections = useSelector(selectSections);
  const insets = useSafeAreaInsets();
  const { actualContainerWidth, showDesktopHeader, width, pagePadding, showFooter, isDesktop } = useResponsiveLayout();
  const [l2, setL2] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const scrollRef = useRef(null);
  const ys = useRef({});

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error: err } = await supabase
        .from('categories').select('id, name, image_url, section_id, sort_order, item_type')
        .is('parent_id', null).eq('is_active', true).order('sort_order');
      if (!alive) return;
      if (err) setError('Failed to load categories. Pull to retry.');
      setL2(data || []);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  // Canonical L1 product order
  const CANONICAL_ORDER = [
    'Grocery & Essentials',
    'Fashion & Lifestyle',
    'Electronics & Appliances',
    'Home & Living',
    'Food & Dining',
    'Baby & Kids',
    'Automotive',
    'Services',
  ];

  // L1 blocks in canonical order; all active L2 categories displayed
  const blocks = useMemo(() => {
    // Collect all active sections
    const activeSecs = sections.filter((s) => s.is_active !== false);

    const sortedSecs = [...activeSecs].sort((a, b) => {
      const idxA = CANONICAL_ORDER.indexOf(a.name);
      const idxB = CANONICAL_ORDER.indexOf(b.name);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return (a.sort_order || 0) - (b.sort_order || 0);
    });

    return sortedSecs
      .map((s) => {
        const isServiceSec = s.item_type === 'service' || s.name === 'Services';
        const secCategories = l2.filter((c) => c.section_id === s.id);
        return { section: s, service: isServiceSec, cats: secCategories };
      })
      .filter((b) => b.cats.length > 0);
  }, [sections, l2]);

  // Responsive grid: 3 cols phone, 4–5 tablet, 6–8 desktop
  const pad = pagePadding;
  const maxW = 1440;
  const inner = Math.min(actualContainerWidth || width || 360, maxW) - pad * 2;
  const gap = width >= 768 ? 16 : 12;
  const cols = width >= 1440 ? 8 : width >= 1180 ? 7 : width >= 1024 ? 6 : width >= 768 ? 5 : width >= 420 ? 4 : 3;
  const tileW = Math.floor((inner - gap * (cols - 1)) / cols);

  const open = (cat, block) => {
    dispatch(setActiveSection(block.section.id));
    if (block.service || cat.item_type === 'service') {
      navigation.navigate('ServiceSubcategories', { category: cat });
    } else {
      navigation.navigate('ProductList', { title: cat.name, source: 'category', categoryId: cat.id, sectionId: block.section.id });
    }
  };

  return (
    <GradientScreen>
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={COLORS.brand} /></View>
      ) : (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ paddingTop: showDesktopHeader ? 24 : insets.top + 16, paddingBottom: showFooter ? 0 : 140, paddingHorizontal: pad, maxWidth: maxW, width: '100%', alignSelf: 'center' }}
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.title, isDesktop && styles.titleDesktop]}>Shop by Category</Text>
          {error && <Text style={styles.error}>{error}</Text>}

          {/* L1 quick-jump chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 12 }} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
            {blocks.map((b) => {
              const Icon = getCategoryIcon(b.section.name);
              return (
                <TouchableOpacity key={b.section.id} style={[styles.chip, b.service && { borderColor: COLORS.service + '66' }]}
                  onPress={() => scrollRef.current?.scrollTo({ y: Math.max((ys.current[b.section.id] || 0) - 8, 0), animated: true })}>
                  <Icon size={14} color={b.service ? COLORS.service : COLORS.brand} />
                  <Text style={styles.chipText}>{b.section.name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {blocks.map((b) => (
            <View key={b.section.id} style={{ marginTop: 26 }} onLayout={(e) => { ys.current[b.section.id] = e.nativeEvent.layout.y; }}>
              <View style={styles.blockHead}>
                <View style={[styles.bar, { backgroundColor: b.service ? COLORS.service : COLORS.brand }]} />
                <Text style={styles.blockTitle}>{b.section.name}</Text>
                <Text style={styles.count}>{b.cats.length}</Text>
              </View>
              <View style={[styles.grid, { gap }]}>
                {b.cats.map((c, i) => (
                  <CategoryTile key={c.id} name={c.name} imageUrl={c.image_url} index={i} width={tileW} onPress={() => open(c, b)} />
                ))}
              </View>
            </View>
          ))}
          {showFooter && <View style={{ marginHorizontal: -pad, marginTop: 24 }}><DesktopFooter /></View>}
        </ScrollView>
      )}
    </GradientScreen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { ...FONTS.h1, fontSize: 26, color: COLORS.textPrimary },
  titleDesktop: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 40, lineHeight: 48, letterSpacing: -0.8 },
  error: { ...FONTS.caption, color: COLORS.danger, marginTop: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.borderLight, ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}) },
  chipText: { ...FONTS.semibold, fontSize: 12, color: COLORS.textPrimary },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  bar: { width: 4, height: 20, borderRadius: 2 },
  blockTitle: { ...FONTS.bold, fontSize: 18, color: COLORS.textPrimary, flexShrink: 1 },
  count: { ...FONTS.medium, fontSize: 12, color: COLORS.textMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
});
