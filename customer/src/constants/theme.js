// Base theme tokens — overridden at runtime by section.theme_color from the DB
export const COLORS = {
  // Surface / background
  bg: '#faf8ff',
  surface: '#ffffff',
  surfaceLight: '#f2f3ff', // surface-container-low
  surfaceLighter: '#eaedff', // surface-container
  surfaceDim: '#d2d9f4',
  surfaceBright: '#faf8ff',

  // Text
  textPrimary: '#131b2e', // on-surface
  textSecondary: '#3d4a3d', // on-surface-variant
  textMuted: '#6d7b6c', // outline

  // Brand (fallback — overridden per section via theme_color from DB)
  brand: '#006e2f', // primary
  brandLight: '#6bff8f', // primary-fixed
  brandDark: '#004b1e', // on-primary-container
  
  // Inverse
  inverseSurface: '#283044',
  inverseOnSurface: '#eef0ff',
  inversePrimary: '#4ae176',

  // Status
  success: '#22c55e',
  warning: '#fd761a', // secondary-container
  danger: '#ba1a1a', // error
  dangerLight: '#ffdad6', // error-container

  // Borders
  border: '#bccbb9', // outline-variant
  borderLight: '#e2e7ff', // surface-container-high
  borderDark: '#6d7b6c', // outline

  // Overlay
  overlay: 'rgba(19, 27, 46, 0.45)', // on-surface with opacity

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
  interactive: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 4,
  },
};
