import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Image } from 'react-native';
import { showAlert } from '../../lib/alert';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import StarRating from '../../components/StarRating';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function ReviewScreen({ route, navigation }) {
  useCustomerLanguage();
  const { orderId, storeId: initialStoreId, items: initialItems } = route.params || {};
  const { profile } = useSelector((state) => state.auth);
  const activeColor = useSelector(selectActiveColor);
  
  // State: array of review objects { product_id, rating, comment, isSubmitted }
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [storeId, setStoreId] = useState(initialStoreId);

  useEffect(() => {
    async function loadData() {
      if (!orderId) {
        setLoading(false);
        return;
      }
      try {
        if (!profile?.id) return;
        const { data: order, error: orderError } = await supabase.from('orders')
          .select('store_id, order_items(*)').eq('id', orderId).eq('customer_id', profile.id)
          .eq('status', 'delivered').single();
        if (orderError) throw orderError;
        const currentItems = order.order_items;
        setStoreId(order.store_id);

        const { data, error } = await supabase
          .from('reviews')
          .select('*')
          .eq('order_id', orderId)
          .eq('customer_id', profile.id);

        if (error) throw error;
        
        const existing = data || [];
        
        // Initialize state for each unique product in the order
        const uniqueProducts = [];
        const seenIds = new Set();
        for (const item of currentItems) {
          if (!item.product_id) continue;
          if (!seenIds.has(item.product_id)) {
            seenIds.add(item.product_id);
            uniqueProducts.push(item);
          }
        }

        const initialReviews = uniqueProducts.map(item => {
          const existingReview = existing.find(r => r.product_id === item.product_id);
          return {
            product_id: item.product_id,
            product_name: item.product_name,
            rating: existingReview ? existingReview.rating : 0,
            comment: existingReview ? (existingReview.comment || '') : '',
            isSubmitted: !!existingReview
          };
        });

        setReviews(initialReviews);
      } catch (err) {
        showAlert(translate("Error"), err.message);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [orderId, initialItems, profile?.id]);

  function updateReview(productId, field, value) {
    setReviews(prev => prev.map(r => 
      r.product_id === productId ? { ...r, [field]: value } : r
    ));
  }

  async function handleSubmit() {
    if (submitting || !profile?.id) return;
    const unsubmitted = reviews.filter(r => !r.isSubmitted);
    
    // We only care about submitting items that have at least a rating > 0
    const toSubmit = unsubmitted.filter(r => r.rating > 0);
    
    if (toSubmit.length === 0) {
      showAlert(translate("Notice"), translate("Please rate at least one product before submitting."));
      return;
    }

    setSubmitting(true);
    try {
      const inserts = toSubmit.map(r => ({
        order_id: orderId,
        customer_id: profile.id,
        store_id: storeId,
        product_id: r.product_id,
        rating: r.rating,
        comment: r.comment.trim(),
      }));

      const { error } = await supabase.from('reviews').insert(inserts);
      if (error) throw error;

      showAlert(translate("Thank You"), translate("Your reviews have been submitted."), [
        { text: translate("OK"), onPress: () => navigation.goBack() }
      ]);
    } catch (err) {
      if (err.code === '23505') {
        showAlert(translate("Error"), translate("You have already reviewed one or more of these products."));
      } else {
        showAlert(translate("Error"), err.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <Text style={styles.title}>{translate("Rate Products")}</Text>
        <Text style={styles.subtitle}>{translate("Order #")}{orderId?.slice(0, 8).toUpperCase()}</Text>
      </View>

      {loading ? (
        <SkeletonRegion label={translate("Loading reviewable products")}>
          <SkeletonRows count={initialItems?.length ? Math.min(initialItems.length, 2) : 2} renderRow={(index) => (
            <View style={styles.card}>
              {initialItems?.[index]?.product_name ? (
                <Text style={styles.productName}>{initialItems[index].product_name}</Text>
              ) : <SkeletonLine width="67%" height={14} lineHeight={24} style={{ marginBottom: SPACING.md }} />}
              <View style={styles.ratingSection}>
                <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                  <SkeletonRows count={5} renderRow={() => <SkeletonBlock width={32} height={32} radius={9} />} />
                </View>
              </View>
            </View>
          )} />
        </SkeletonRegion>
      ) : reviews.length === 0 ? (
        <Text style={styles.emptyText}>{translate("No reviewable products in this order.")}</Text>
      ) : (
        reviews.map(r => (
          <View key={r.product_id} style={[styles.card, r.isSubmitted && styles.submittedCard]}>
            <Text style={styles.productName}>{r.product_name}</Text>
            
            {r.isSubmitted ? (
              <View style={styles.submittedContainer}>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Text key={star} style={{ color: star <= r.rating ? COLORS.warning : COLORS.border, fontSize: 20 }}>★</Text>
                  ))}
                </View>
                {r.comment ? <Text style={styles.submittedComment}>"{r.comment}"</Text> : null}
                <Text style={styles.submittedLabel}>{translate("Already submitted")}</Text>
              </View>
            ) : (
              <>
                <View style={styles.ratingSection}>
                  <StarRating rating={r.rating} onRate={(val) => updateReview(r.product_id, 'rating', val)} size={32} />
                </View>
                
                {r.rating > 0 && (
                  <View style={styles.commentSection}>
                    <TextInput
                      style={[styles.input, styles.textarea]}
                      value={r.comment}
                      onChangeText={(text) => updateReview(r.product_id, 'comment', text)}
                      placeholder={translate("What did you like or dislike?")}
                      placeholderTextColor={COLORS.textMuted}
                      multiline
                    />
                  </View>
                )}
              </>
            )}
          </View>
        ))
      )}

      {reviews.some(r => !r.isSubmitted) && (
        <TouchableOpacity
          style={[styles.submitBtn, { backgroundColor: activeColor }, submitting && styles.disabled]}
          onPress={handleSubmit}
          disabled={submitting}
          activeOpacity={0.7}
        >
          {submitting ? (
            <ActivityIndicator color={COLORS.white} />
          ) : (
            <Text style={styles.submitText}>{translate("Submit Reviews")}</Text>
          )}
        </TouchableOpacity>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xl, paddingBottom: 100 },
  header: { alignItems: 'center', marginBottom: SPACING.xxl },
  title: { ...FONTS.h2 },
  subtitle: { ...FONTS.caption, marginTop: 4 },
  emptyText: { ...FONTS.medium, color: COLORS.textSecondary, textAlign: 'center', marginTop: SPACING.xxl },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.lg, marginBottom: SPACING.lg, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2 },
  submittedCard: { backgroundColor: COLORS.surfaceLight, opacity: 0.8 },
  productName: { ...FONTS.h3, marginBottom: SPACING.md },
  ratingSection: { alignItems: 'center', marginVertical: SPACING.sm },
  commentSection: { marginTop: SPACING.md },
  input: { backgroundColor: COLORS.bg, borderRadius: RADIUS.md, paddingHorizontal: SPACING.lg, paddingVertical: 12, color: COLORS.textPrimary, borderWidth: 1, borderColor: COLORS.border },
  textarea: { minHeight: 80, textAlignVertical: 'top' },
  submitBtn: { paddingVertical: 14, borderRadius: RADIUS.md, alignItems: 'center', marginTop: SPACING.xl },
  submitText: { ...FONTS.semibold, color: COLORS.white, fontSize: 15 },
  disabled: { opacity: 0.5 },
  submittedContainer: { marginTop: SPACING.sm },
  starsRow: { flexDirection: 'row', gap: 4 },
  submittedComment: { ...FONTS.regular, fontSize: 14, fontStyle: 'italic', color: COLORS.textSecondary, marginTop: SPACING.sm },
  submittedLabel: { ...FONTS.caption, color: COLORS.success, marginTop: SPACING.sm, fontWeight: '600' }
});
