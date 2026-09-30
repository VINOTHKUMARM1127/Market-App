import { useWindowDimensions, Platform } from 'react-native';

export function useResponsiveLayout() {
  const { width } = useWindowDimensions();
  
  // Define breakpoints
  const isWeb = Platform.OS === 'web';
  const isMobile = width < 768;
  const isTablet = width >= 768 && width < 1024;
  const isDesktop = width >= 1024;
  const isLargeDesktop = width >= 1440;

  // Derive layout traits
  const showDesktopHeader = isWeb && (isTablet || isDesktop);
  const showMobileTabs = !showDesktopHeader;
  const showDesktopSidebar = isWeb && isDesktop;

  // Maximum content width based on current size
  let maxContentWidth = '100%';
  if (showDesktopHeader) {
    if (isDesktop) maxContentWidth = '100%'; 
    else if (isTablet) maxContentWidth = 960;
  }

  const containerWidthRaw = typeof maxContentWidth === 'number' ? Math.min(width, maxContentWidth) : width;
  const actualContainerWidth = showDesktopSidebar ? containerWidthRaw - 260 : containerWidthRaw;

  // Calculate number of grid columns and exact card width
  const desktopCardWidth = 200;
  const gridPadding = 24; // SPACING.lg estimate
  const cardGap = 12; // SPACING.sm estimate

  const availableWidth = Math.max(0, actualContainerWidth - (gridPadding * 2));
  let numColumns = Math.floor((availableWidth + cardGap) / (desktopCardWidth + cardGap));
  
  if (numColumns < 2) {
    numColumns = 2;
  }

  return {
    isWeb,
    isMobile,
    isTablet,
    isDesktop,
    isLargeDesktop,
    showDesktopHeader,
    showDesktopSidebar,
    showMobileTabs,
    maxContentWidth,
    actualContainerWidth,
    numColumns,
    desktopCardWidth,
    width,
  };
}
