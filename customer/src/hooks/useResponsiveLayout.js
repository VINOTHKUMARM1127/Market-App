import { useWindowDimensions, Platform } from 'react-native';

export const MAX_PAGE_WIDTH = 1440;

/**
 * Responsive layout traits.
 *   mobile  < 768   → floating pill tab bar, two product columns
 *   tablet  768–1023 (web) → top header, 2–3 column grids
 *   desktop ≥ 1024 (web)   → top header + L1 category bar, up to 1440px page, footer
 */
export function useResponsiveLayout() {
  const { width } = useWindowDimensions();

  const isWeb = Platform.OS === 'web';
  const isMobile = width < 768;
  const isTablet = width >= 768 && width < 1024;
  const isDesktop = width >= 1024;
  const isLargeDesktop = width >= 1440;

  const showDesktopHeader = isWeb && (isTablet || isDesktop);
  const showMobileTabs = !showDesktopHeader;
  // The left sidebar was replaced by the header's category bar. Kept (always false) so
  // legacy callers keep working.
  const showDesktopSidebar = false;
  const showFooter = isWeb && (isTablet || isDesktop);

  // Page gutter used by the redesigned screens
  const pagePadding = isDesktop ? 48 : isTablet ? 32 : 16;

  // The page never grows past 1440px; the shell centres it.
  const maxContentWidth = showDesktopHeader ? MAX_PAGE_WIDTH : '100%';
  const actualContainerWidth = showDesktopHeader ? Math.min(width, MAX_PAGE_WIDTH) : width;
  // Usable width between the page gutters
  const innerWidth = Math.max(0, actualContainerWidth - pagePadding * 2);

  // Product grid: ~220px cards on desktop, 3 on tablet, 2 on mobile
  const desktopCardWidth = 220;
  const cardGap = isDesktop ? 20 : 12;
  let numColumns;
  if (isDesktop) numColumns = Math.max(3, Math.floor((innerWidth + cardGap) / (desktopCardWidth + cardGap)));
  else if (isTablet) numColumns = 3;
  else numColumns = 2;

  return {
    isWeb,
    isMobile,
    isTablet,
    isDesktop,
    isLargeDesktop,
    showDesktopHeader,
    showDesktopSidebar,
    showMobileTabs,
    showFooter,
    maxContentWidth,
    actualContainerWidth,
    pagePadding,
    innerWidth,
    numColumns,
    productGridCardWidth: Math.max(0, Math.floor((innerWidth - cardGap * (numColumns - 1)) / numColumns)),
    cardGap,
    desktopCardWidth,
    width,
  };
}
