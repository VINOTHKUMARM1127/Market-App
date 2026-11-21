import { Platform } from 'react-native';

// Base theme tokens — overridden at runtime by section.theme_color from the DB
export const COLORS = {
  // Surface / background
  bg: '#ffffff',
  surface: '#ffffff',
  surfaceLight: '#f0f5f2', // surface-container-low
  surfaceLighter: '#e8efe9', // surface-container
  surfaceDim: '#d0dbd2',
  surfaceBright: '#f7faf8',

  // Text
  textPrimary: '#14201A', // on-surface
  textSecondary: '#3d4a3d', // on-surface-variant
  textMuted: '#5F6D65', // outline

  // Brand (fallback — overridden per section via theme_color from DB)
  brand: '#0A7F38', // primary
  brandLight: '#6bff8f', // primary-fixed
  brandDark: '#004b1e', // on-primary-container
  
  // Inverse
  inverseSurface: '#1a2e1f',
  inverseOnSurface: '#eef5f0',
  inversePrimary: '#4ae176',

  // Status
  success: '#22c55e',
  warning: '#fd761a', // secondary-container
  danger: '#ba1a1a', // error
  dangerLight: '#ffdad6', // error-container

  // Borders
  border: '#bccbb9', // outline-variant
  borderLight: '#E3E9E5', // surface-container-high
  borderDark: '#6d7b6c', // outline

  // Overlay
  overlay: 'rgba(19, 27, 46, 0.45)', // on-surface with opacity

  service: '#C94F0E',
  gradientProducts: ['#E6F6EB', '#FFFFFF'],
  gradientServices: ['#FFEFE2', '#FFFFFF'],
  white: '#ffffff',
  black: '#000000',
  transparent: 'transparent',
};

export const SPACING = {
  xs: 4, // stack-sm
  sm: 8, // stack-md
  md: 12, // gutter
  lg: 16, // margin-mobile
  xl: 24, // stack-lg
  xxl: 32, // section-gap
  xxxl: 48,
};

export const RADIUS = {
  sm: 4,
  md: 12,
  lg: 16, // Product cards / banners
  xl: 24,
  full: 9999, // Buttons & chips
};

// "Plus Jakarta Sans" typography
export const FONTS = {
  regular: { fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: COLORS.textPrimary, lineHeight: 20 },
  medium: { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: COLORS.textPrimary, lineHeight: 20 },
  semibold: { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: COLORS.textPrimary, lineHeight: 20 },
  bold: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: COLORS.textPrimary, lineHeight: 20 },
  h1: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 24, color: COLORS.textPrimary, lineHeight: 32 }, // headline-lg
  h2: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 20, color: COLORS.textPrimary, lineHeight: 28 }, // headline-md
  h3: { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 18, color: COLORS.textPrimary, lineHeight: 24 }, // headline-sm
  caption: { fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: COLORS.textMuted, lineHeight: 16 }, // body-sm
  small: { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: COLORS.textMuted, lineHeight: 16, letterSpacing: 0.24 }, // label-md
  label: { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: COLORS.textPrimary, lineHeight: 20, letterSpacing: 0.14 }, // label-lg
  price: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 18, color: COLORS.textPrimary, lineHeight: 24 }, // price-display
};

export const SHADOWS = {
  interactive: Platform.select({
    web: {
      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.04)',
    },
    default: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.04,
      shadowRadius: 12,
      elevation: 4,
    },
  }),
};
