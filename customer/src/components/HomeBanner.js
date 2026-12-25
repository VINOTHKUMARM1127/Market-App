import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import { SkeletonBlock, SkeletonLine } from './Skeleton';
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowRight, Sparkles } from 'lucide-react-native';
import ImageWithFallback from './ImageWithFallback';
import { thumbnailUrl } from '../lib/imageUtils';
import { COLORS, FONTS } from '../constants/theme';

export default function HomeBanner({ banner, width, onPress }) {
  useCustomerLanguage();
  const isWeb = Platform.OS === 'web';
  const hasImage = Boolean(banner?.image_url);
  const title = banner?.title || translate("Fresh Groceries Delivered in Minutes!");
  const subtitle = banner?.subtitle || banner?.description || translate("Up to 30% OFF on daily essentials & fresh produce");
  const ctaText = banner?.cta_text || translate('Shop Now');

  // If the banner only has an image and is explicitly an image-only banner format (e.g. promotional artwork)
  const isImageOnly = hasImage && !banner?.title;

  if (isImageOnly) {
    return (
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => onPress && onPress(banner)}
        style={[styles.container, { width }, isWeb && styles.webCursor]}
        accessibilityRole="button"
        accessibilityLabel={title}
      >
        <ImageWithFallback
          uri={thumbnailUrl(banner.image_url)}
          style={styles.fullImage}
          contentFit="cover"
        />
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={() => onPress && onPress(banner)}
      style={[styles.container, { width }, isWeb && styles.webCursor]}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
    >
      <LinearGradient
        colors={['#07843D', '#0A5C2A']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradientCard}
      >
        {/* Background decorative circles */}
        <View style={styles.decorCircle1} />
        <View style={styles.decorCircle2} />

        <View style={styles.contentRow}>
          <View style={styles.textColumn}>
            <View style={styles.badgeRow}>
              <View style={styles.specialBadge}>
                <Sparkles size={11} color="#FFDF00" strokeWidth={2.5} />
                <Text style={styles.specialBadgeText}>{translate("SPECIAL OFFER")}</Text>
              </View>
            </View>

            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>

            <Text style={styles.subtitle} numberOfLines={2}>
              {subtitle}
            </Text>

            <View style={styles.ctaButton}>
              <Text style={styles.ctaText}>{ctaText}</Text>
              <ArrowRight size={14} color="#07843D" strokeWidth={2.5} style={{ marginLeft: 5 }} />
            </View>
          </View>

          {hasImage ? (
            <View style={styles.imageColumn}>
              <ImageWithFallback
                uri={thumbnailUrl(banner.image_url, 300, 85)}
                style={styles.illustrationImage}
                contentFit="contain"
              />
            </View>
          ) : (
            <View style={styles.imageColumn}>
              <Image
                source={require('../../assets/hero_groceries_crate.jpg')}
                style={styles.illustrationImage}
                resizeMode="contain"
              />
            </View>
          )}
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
}

export function HomeBannerSkeleton({ width }) {
  return (
    <View style={[styles.container, { width }]}>
      <View style={[styles.gradientCard, { backgroundColor: COLORS.surfaceLight }]}>
        <View style={styles.contentRow}>
          <View style={styles.textColumn}>
            <SkeletonBlock width={90} height={19} radius={12} style={styles.badgeRow} />
            <SkeletonLine width="82%" height={14} lineHeight={22} style={{ marginBottom: 4 }} />
            <SkeletonLine width="93%" height={9} lineHeight={16} />
            <SkeletonLine width="69%" height={9} lineHeight={16} style={{ marginBottom: 12 }} />
            <SkeletonBlock width={100} height={30} radius={18} />
          </View>
          <View style={styles.imageColumn}><SkeletonBlock style={styles.illustrationImage} radius={12} /></View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#07843D',
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  webCursor: {
    cursor: 'pointer',
  },
  gradientCard: {
    paddingVertical: 18,
    paddingHorizontal: 18,
    borderRadius: 20,
    minHeight: 156,
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  decorCircle1: {
    position: 'absolute',
    top: -40,
    right: -20,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  decorCircle2: {
    position: 'absolute',
    bottom: -50,
    right: 80,
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  textColumn: {
    flex: 1,
    paddingRight: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  specialBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
  },
  specialBadgeText: {
    ...FONTS.bold,
    fontSize: 9,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  title: {
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    fontSize: 18,
    lineHeight: 22,
    color: '#FFFFFF',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  subtitle: {
    ...FONTS.medium,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(255,255,255,0.85)',
    marginBottom: 12,
  },
  ctaButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  ctaText: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 12,
    color: '#07843D',
  },
  imageColumn: {
    width: 105,
    height: 115,
    alignItems: 'center',
    justifyContent: 'center',
  },
  illustrationImage: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  fullImage: {
    width: '100%',
    height: 156,
    borderRadius: 20,
  },
});
