import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity } from 'react-native';
import { useSelector } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import RequireLogin from '../../components/RequireLogin';
import FirstProductPhoto from '../../components/ProductPhoto';
import { SkeletonBlock, SkeletonRows } from '../../components/Skeleton';
import { COLORS, FONTS, SPACING } from '../../constants/theme';
import supabase from '../../lib/supabase';

const size = 20;
export default function MyReviewsScreen() {
  useCustomerLanguage();
  const id = useSelector(state => state.auth.profile?.id);
  const [page, setPage] = useState(0);
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState(null);
  useFocusEffect(useCallback(() => {
    if (!id) return;
    let active = true;
    setResult(null);
    supabase.from('reviews').select('id, rating, comment, created_at, product:products(name,images)')
      .eq('customer_id', id).order('created_at', { ascending: false }).order('id')
      .range(page * size, page * size + size)
      .then(({ data, error }) => { if (active) setResult({ id, page, data, error }); });
    return () => { active = false; };
  }, [id, page, attempt]));
  const current = result?.id === id && result?.page === page ? result : null;
  return <RequireLogin>
    <FlatList key={page} contentContainerStyle={{ padding: SPACING.lg, paddingBottom: 120, maxWidth: 820, width: '100%', alignSelf: 'center' }}
      data={current?.data?.slice(0, size) ?? []} keyExtractor={item => item.id}
      ListHeaderComponent={<Text style={{ ...FONTS.h2, marginBottom: 16 }}>{translate("My Reviews")}</Text>}
      ListEmptyComponent={!current ? <SkeletonRows count={4} renderRow={() => <SkeletonBlock height={96} />} />
        : current.error ? <TouchableOpacity onPress={() => retry(n => n+1)}><Text>{translate("Could not load reviews. Tap to retry.")}</Text></TouchableOpacity>
        : <Text>{translate("No reviews yet")}</Text>}
      renderItem={({ item }) => <View style={{ flexDirection: 'row', gap: 14, padding: SPACING.md, backgroundColor: COLORS.surface, borderRadius: 16, marginBottom: 12 }}>
        <FirstProductPhoto images={item.product?.images} name={item.product?.name} style={{ width: 64, height: 64, borderRadius: 12 }} />
        <View style={{ flex: 1 }}>
          <Text style={FONTS.bold}>{item.product?.name || translate("Order review")}</Text>
          <Text style={{ color: COLORS.brand }}>{'★'.repeat(item.rating)}{'☆'.repeat(5-item.rating)}</Text>
          {!!item.comment && <Text>{item.comment}</Text>}
          <Text style={{ color: COLORS.textSecondary }}>{new Date(item.created_at).toLocaleDateString('en-IN')}</Text>
        </View>
      </View>}
      ListFooterComponent={<View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {page > 0 && <TouchableOpacity onPress={() => setPage(page-1)}><Text>{translate("Newer reviews")}</Text></TouchableOpacity>}
        {current?.data?.length > size && <TouchableOpacity onPress={() => setPage(page+1)}><Text>{translate("Older reviews")}</Text></TouchableOpacity>}
      </View>} />
  </RequireLogin>;
}
