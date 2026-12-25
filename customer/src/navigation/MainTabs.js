import { translate } from '../lib/language';
import { useLanguage } from '../lib/language';
import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { View, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { showLoginPrompt } from '../store/slices/authSlice';
import HomeStack from './HomeStack';
import CategoriesStack from './CategoriesStack';
import CartStack from './CartStack';
import OrdersStack from './OrdersStack';
import ProfileStack from './ProfileStack';
import { selectActiveColor } from '../store/slices/themeSlice';
import { selectCartCount } from '../store/slices/cartSlice';
import { COLORS } from '../constants/theme';
import FloatingTabBar from '../components/FloatingTabBar';

const Tab = createBottomTabNavigator();

import { Home, Package, User, ShoppingCart, LayoutGrid } from 'lucide-react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';

function TabIcon({ name, focused, color }) {
  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: withSpring(focused ? 1.15 : 1) }]
    };
  });

  const isWeb = Platform.OS === 'web';

  let IconComp;
  let strokeWidth = focused ? 2.5 : 2;
  let fill = focused ? color : 'transparent';
  
  if (name === 'HomeTab') IconComp = Home;
  else if (name === 'CategoriesTab') IconComp = LayoutGrid;
  else if (name === 'CartTab') IconComp = ShoppingCart;
  else if (name === 'OrdersTab') {
    IconComp = Package;
    fill = 'transparent'; // Package has no standard filled variant
  }
  else if (name === 'ProfileTab') IconComp = User;
  else IconComp = Home;

  if (isWeb) {
    return (
      <View style={{ transform: [{ scale: focused ? 1.15 : 1 }] }}>
        <IconComp size={24} color={color} strokeWidth={strokeWidth} fill={fill} />
      </View>
    );
  }

  return (
    <Animated.View style={animatedStyle}>
      <IconComp size={24} color={color} strokeWidth={strokeWidth} fill={fill} />
    </Animated.View>
  );
}

import { useResponsiveLayout } from '../hooks/useResponsiveLayout';

export default function MainTabs() {
  const { t } = useLanguage();
  const dispatch = useDispatch();
  const { session } = useSelector((state) => state.auth);
  const activeColor = useSelector(selectActiveColor);
  const cartCount = useSelector(selectCartCount);
  const { showDesktopHeader } = useResponsiveLayout();

  return (
    <Tab.Navigator
      tabBar={(props) => (showDesktopHeader ? null : <FloatingTabBar {...props} />)}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          display: showDesktopHeader ? 'none' : 'flex',
          backgroundColor: COLORS.surface,
          borderTopColor: COLORS.border,
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 8,
          paddingTop: 4,
        },
        tabBarActiveTintColor: activeColor,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
        tabBarIcon: ({ focused, color }) => (
          <TabIcon name={route.name} focused={focused} color={color} />
        ),
      })}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeStack}
        options={{ tabBarLabel: t('Home') }}
        listeners={({ navigation }) => ({
          tabPress: () => navigation.navigate('HomeTab', { screen: 'Home' }),
        })}
      />
      <Tab.Screen
        name="CategoriesTab"
        component={CategoriesStack}
        options={{ tabBarLabel: t('Categories') }}
      />
      <Tab.Screen
        name="CartTab"
        component={CartStack}
        options={{
          tabBarLabel: t('Cart'),
          tabBarBadge: cartCount > 0 ? cartCount : undefined,
        }}
        listeners={({ navigation }) => ({
          tabPress: () => navigation.navigate('CartTab', { screen: 'Cart' }),
        })}
      />
      <Tab.Screen
        name="OrdersTab"
        component={OrdersStack}
        options={{
          tabBarLabel: t('Orders'),
        }}
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            if (!session) {
              e.preventDefault();
              dispatch(showLoginPrompt({ message: translate("Sign in to view your orders.") }));
            } else {
              navigation.navigate('OrdersTab', { screen: 'Orders' });
            }
          },
        })}
      />
      <Tab.Screen
        name="ProfileTab"
        component={ProfileStack}
        options={{ tabBarLabel: t('Profile') }}
        listeners={() => ({
          tabPress: (e) => {
            if (!session) {
              e.preventDefault();
              dispatch(showLoginPrompt({ message: translate("Sign in to view your profile.") }));
            }
          },
        })}
      />
    </Tab.Navigator>
  );
}
