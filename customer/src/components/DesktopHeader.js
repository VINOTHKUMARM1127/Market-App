import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, Platform, Pressable } from 'react-native';
import { useSelector } from 'react-redux';
import { selectActiveColor } from '../store/slices/themeSlice';
import { selectCartCount } from '../store/slices/cartSlice';
import { selectWishlistIds } from '../store/slices/wishlistSlice';
import { COLORS, SPACING, FONTS, RADIUS } from '../constants/theme';
import { Search, Home, ShoppingCart, Package, User, Heart } from 'lucide-react-native';

const NAV_ITEMS = [
  { name: 'HomeTab', label: 'Home', icon: Home, screen: 'Home' },
  { name: 'OrdersTab', label: 'Orders', icon: Package, screen: 'Orders' },
];

const isWeb = Platform.OS === 'web';

const NavItem = ({ label, icon: Icon, isActive, activeColor, badgeCount, onPress }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <Pressable
      style={[styles.navItem, isHovered && isWeb && styles.navItemHovered]}
      onPress={onPress}
      onHoverIn={() => isWeb && setIsHovered(true)}
      onHoverOut={() => isWeb && setIsHovered(false)}
    >
      <View>
        <Icon size={20} color={isActive || isHovered ? activeColor : COLORS.textPrimary} />
        {badgeCount > 0 && (
          <View style={[styles.badge, { backgroundColor: activeColor }]}>
            <Text style={styles.badgeText}>{badgeCount}</Text>
          </View>
        )}
      </View>
      <Text style={[
        styles.navLabel,
        (isActive || isHovered) && { color: activeColor },
        isActive && { fontWeight: '700' }
      ]}>
        {label}
      </Text>
    </Pressable>
  );
};

export default function DesktopHeader({ currentRouteName = 'HomeTab', navigation }) {
  const activeColor = useSelector(selectActiveColor);
  const cartCount = useSelector(selectCartCount);
  const wishlistIds = useSelector(selectWishlistIds);
  const wishlistCount = wishlistIds?.length || 0;
  const { session } = useSelector((state) => state.auth);
  
  // Navigate function matching the logic of bottom tabs
  function handleNav(tabName, screenName) {
    const nav = navigation?.current || navigation;
    if (nav?.isReady?.() || nav) {
      nav.navigate('Main', {
        screen: tabName,
        params: screenName ? { screen: screenName } : undefined,
      });
    }
  }

  const handleSignIn = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
      sessionStorage.setItem('door2life_redirect', window.location.pathname);
    }
    const nav = navigation?.current || navigation;
    nav?.navigate('Login');
  };

  return (
    <View style={styles.header}>
      <View style={styles.container}>
        {/* Logo / Brand */}
        <TouchableOpacity style={styles.brand} onPress={() => handleNav('HomeTab', 'Home')}>
          <Image source={require('../../assets/icon.png')} style={styles.logo} resizeMode="contain" />
        </TouchableOpacity>

        {/* Desktop Search */}
        <TouchableOpacity 
          style={styles.searchBar} 
          onPress={() => handleNav('HomeTab', 'Search')}
          activeOpacity={0.8}
        >
          <Search size={20} color={COLORS.textMuted} />
          <Text style={styles.searchText}>Search for products...</Text>
        </TouchableOpacity>

        {/* Navigation Links */}
        <View style={styles.navLinks}>
          {NAV_ITEMS.map((item) => (
            <NavItem
              key={item.name}
              label={item.label}
              icon={item.icon}
              isActive={currentRouteName === item.name}
              activeColor={activeColor}
              onPress={() => handleNav(item.name, item.screen)}
            />
          ))}

          <NavItem
            label="Cart"
            icon={ShoppingCart}
            isActive={currentRouteName === 'CartTab'}
            activeColor={activeColor}
            badgeCount={cartCount}
            onPress={() => handleNav('CartTab', 'Cart')}
          />

          <NavItem
            label="Wishlist"
            icon={Heart}
            isActive={currentRouteName === 'Wishlist'}
            activeColor={activeColor}
            badgeCount={wishlistCount}
            onPress={() => handleNav('HomeTab', 'Wishlist')}
          />

          {session ? (
            <NavItem
              label="Profile"
              icon={User}
              isActive={currentRouteName === 'ProfileTab'}
              activeColor={activeColor}
              onPress={() => handleNav('ProfileTab', 'Profile')}
            />
          ) : (
            <TouchableOpacity
              style={[styles.signInBtn, { backgroundColor: activeColor }]}
              onPress={handleSignIn}
              activeOpacity={0.8}
            >
              <Text style={styles.signInBtnText}>Sign In</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    width: '100%',
    zIndex: 100, // Stay above content
  },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 1400, // Max width of header content
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logo: {
    width: 120,
    height: 40,
  },
  searchBar: {
    flex: 1,
    maxWidth: 400,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginHorizontal: 32,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  searchText: {
    ...FONTS.regular,
    color: COLORS.textMuted,
    marginLeft: 12,
  },
  navLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
    ...Platform.select({
      web: {
        transition: 'all 0.2s ease',
        cursor: 'pointer',
      }
    })
  },
  navItemHovered: {
    backgroundColor: COLORS.surfaceLight,
  },
  navLabel: {
    ...FONTS.semibold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  badge: {
    position: 'absolute',
    top: -8,
    right: -10,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: COLORS.surface,
    fontSize: 10,
    fontWeight: 'bold',
  },
  signInBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
      }
    }),
  },
  signInBtnText: {
    ...FONTS.semibold,
    color: COLORS.white,
    fontSize: 14,
  },
});
