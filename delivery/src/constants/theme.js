// Provider app theme — dark mode matching customer app
export const COLORS = {
  // Surface / background
  bg: '#FBF9F6',
  surface: '#FFFFFF',
  surfaceLight: '#F5F1EA',
  surfaceLighter: '#EDE6D8',

  // Text
  textPrimary: '#1C1917',
  textSecondary: '#5C5650',
  textMuted: '#857D73', // Updated for contrast

  // Brand — warm amber
  brand: '#F59E0B',
  brandLight: '#FBBF24',
  brandDark: '#D97706',

  // Status
  success: '#16A34A',
  warning: '#F59E0B',
  danger: '#DC2626',
  info: '#4C6FFF',

  // Borders
  border: 'rgba(28,25,23,0.08)',
  borderLight: 'rgba(28,25,23,0.12)',

  // Overlay
  overlay: 'rgba(20,17,15,0.45)',

  white: '#FFFFFF',
  black: '#000000',
};

// New — light theme needs elevation via shadow
export const SHADOWS = {
  sm: { shadowColor: '#1C1917', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3, elevation: 2 },
  md: { shadowColor: '#1C1917', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 10, elevation: 4 },
  lg: { shadowColor: '#1C1917', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.12, shadowRadius: 20, elevation: 8 },
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
};

export const FONTS = {
  regular: { fontSize: 14, color: COLORS.textPrimary },
  medium: { fontSize: 14, fontWeight: '500', color: COLORS.textPrimary },
  semibold: { fontSize: 14, fontWeight: '600', color: COLORS.textPrimary },
  bold: { fontSize: 14, fontWeight: '700', color: COLORS.textPrimary },
  h1: { fontSize: 24, fontWeight: '700', color: COLORS.textPrimary },
  h2: { fontSize: 20, fontWeight: '700', color: COLORS.textPrimary },
  h3: { fontSize: 16, fontWeight: '600', color: COLORS.textPrimary },
  caption: { fontSize: 12, color: COLORS.textMuted },
  small: { fontSize: 11, color: COLORS.textMuted },
};
