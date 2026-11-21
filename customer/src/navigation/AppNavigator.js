import React, { useEffect, useState } from 'react';
import { View, Platform } from 'react-native';
import { NavigationContainer, DefaultTheme, getPathFromState, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as Linking from 'expo-linking';
import { useSelector, useDispatch, useStore } from 'react-redux';
import { setSession, setLoading, fetchProfile, clearAuth, hideLoginPrompt } from '../store/slices/authSlice';
import { fetchSections } from '../store/slices/themeSlice';
import { fetchWishlist, toggleWishlist } from '../store/slices/wishlistSlice';
import { fetchCart, addToCartWithSync } from '../store/slices/cartSlice';
import supabase from '../lib/supabase';
import { showAlert } from '../lib/alert';
import MainTabs from './MainTabs';
import SplashScreen from '../screens/auth/SplashScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import OtpScreen from '../screens/auth/OtpScreen';
import ProfileSetupScreen from '../screens/auth/ProfileSetupScreen';
import LocationPermissionScreen from '../screens/auth/LocationPermissionScreen';
import NotFoundScreen from '../screens/auth/NotFoundScreen';
import LoginPromptModal from '../components/LoginPromptModal';
import { COLORS } from '../constants/theme';
import DesktopHeader from '../components/DesktopHeader';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: COLORS.brand,
    background: COLORS.bg,
    card: COLORS.surface,
    text: COLORS.textPrimary,
    border: COLORS.border,
    notification: COLORS.danger,
  },
};
const prefix = Linking.createURL('/');

const RootStack = createNativeStackNavigator();

const webLinkingConfig = {
  prefixes: [prefix, 'http://localhost:8081', 'https://door2life.in'],
  config: {
    screens: {
      // Auth Routes
      Login: 'login',
      Otp: 'otp',
      ProfileSetup: 'profile-setup',
      
      // Main Routes
      Main: {
        path: '',
        screens: {
          HomeTab: {
            path: '',
            screens: {
              Home: '',
              Category: 'category/:id',
              ProductList: 'products',
              ProductDetail: 'product/:id',
              StoreList: 'stores',
              StoreDetail: 'store/:storeId',
              Search: 'search',
              Wishlist: 'wishlist',
              ServiceCategories: 'services',
              ServiceSubcategories: 'services/category/:categoryId',
              ServiceRequest: 'services/request/:serviceId?',
            }
          },
          CategoriesTab: {
            screens: {
              AllCategories: 'categories',
              ProductList: 'categories/browse/:categoryId',
              ProductDetail: 'categories/product/:id',
              ServiceSubcategories: 'categories/services/:categoryId',
              ServiceRequest: 'categories/services/request/:serviceId',
            }
          },
          CartTab: {
            screens: {
              Cart: 'cart',
              Checkout: 'checkout',
              Payment: 'payment/:orderId',
              PaymentPending: 'payment-pending/:orderId',
              OrderConfirmation: 'order-confirmation/:orderId',
            }
          },
          OrdersTab: {
            screens: {
              Orders: 'orders',
              OrderDetail: 'orders/:orderId',
              OrderTracking: 'orders/:orderId/track',
              Review: 'review/:orderId',
            }
          },
          ProfileTab: {
            screens: {
              Profile: 'profile',
              Addresses: 'addresses',
              AddAddress: 'addresses/new',
              Support: 'support',
              Language: 'language',
            }
          },
        }
      },
      NotFound: '*'
    }
  },
  getPathFromState(state, options) {
    const path = getPathFromState(state, options);
    return /^\/?otp\?/.test(path) ? path.split('?')[0] : path;
  },
  documentTitle: {
    formatter: (options, route) => {
      const routeName = route?.name;
      // Use explicit title option, or route name if appropriate
      const title = options?.title || (routeName !== 'Home' && routeName !== 'HomeTab' ? routeName : 'Home');
      return title ? `${title} | Door2Life` : 'Door2Life';
    }
  }
};

const linking = Platform.OS === 'web' ? webLinkingConfig : undefined;

export default function AppNavigator() {
  const dispatch = useDispatch();
  const store = useStore();
  const { session, profile, loading } = useSelector((state) => state.auth);
  const { showDesktopHeader, maxContentWidth } = useResponsiveLayout();
  const navigationRef = useNavigationContainerRef();
  const [currentRouteName, setCurrentRouteName] = useState('HomeTab');
  const [currentCategoryId, setCurrentCategoryId] = useState(null);
  const initialLoadDone = React.useRef(false);

  useEffect(() => {
    // Check initial session
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      dispatch(setSession(s));
      // Don't hide splash yet — wait for profile fetch triggered by onAuthStateChange.
      // If there's no session, we can safely hide splash now.
      if (!s) dispatch(setLoading(false));
    }).catch(() => dispatch(setLoading(false)));

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, newSession) => {
        dispatch(setSession(newSession));
        // Fetch data on sign-in, initial session, or token refresh
        if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && newSession?.user) {
          
          const loadUserData = async () => {
            if (!initialLoadDone.current || event === 'INITIAL_SESSION') {
              await Promise.all([
                dispatch(fetchProfile(newSession.user.id)),
                dispatch(fetchWishlist(newSession.user.id)),
                dispatch(fetchCart(newSession.user.id)),
              ]);
              initialLoadDone.current = true;
            }

            const pending = store.getState().auth.loginPrompt?.pending;
            if (pending) {
              if (pending.type === 'wishlist' && pending.productId) {
                dispatch(toggleWishlist({ userId: newSession.user.id, productId: pending.productId, wasWishlisted: false }));
              } else if (pending.type === 'cart' && pending.item) {
                dispatch(addToCartWithSync({ userId: newSession.user.id, item: pending.item }));
              }
              dispatch(hideLoginPrompt());
            }

            if (Platform.OS === 'web' && event === 'SIGNED_IN') {
              const redirect = sessionStorage.getItem('door2life_redirect');
              if (redirect) {
                sessionStorage.removeItem('door2life_redirect');
                // Allow state to settle, then redirect
                setTimeout(() => {
                  window.location.replace(redirect);
                }, 100);
              }
            }
          };

          // On Web, Google OAuth redirect triggers SIGNED_IN. We must verify conflict here.
          if (Platform.OS === 'web' && newSession.user.app_metadata?.provider === 'google') {
            supabase.rpc('check_email_conflict', {
              p_email: newSession.user.email,
              p_attempted_role: 'customer',
            }).then(({ data: conflictMsg, error: conflictErr }) => {
              if (!conflictErr && conflictMsg) {
                supabase.auth.signOut();
                showAlert('Account Conflict', conflictMsg, [{ text: 'OK' }]);
                return;
              }
              loadUserData();
            }).catch(() => loadUserData());
          } else {
            loadUserData();
          }
        }
        // Re-sync wishlist from DB on token refresh to stay current
        if (event === 'TOKEN_REFRESHED' && newSession?.user) {
          dispatch(fetchWishlist(newSession.user.id));
        }
        if (event === 'SIGNED_OUT') {
          initialLoadDone.current = false;
          dispatch(clearAuth());
        }
      }
    );

    // Load sections for theming
    dispatch(fetchSections());

    return () => subscription.unsubscribe();
  }, [dispatch]);

  const [minDone, setMinDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setMinDone(true), 1500);
    return () => clearTimeout(t);
  }, []);

  if (loading || !minDone) {
    return <SplashScreen />;
  }

  const needsProfileSetup = session && profile && !profile.name;

  return (
    <NavigationContainer 
      theme={navTheme} 
      linking={linking}
      ref={navigationRef}
      onReady={() => {
        const route = navigationRef.getCurrentRoute();
        setCurrentRouteName(route?.name || 'HomeTab');
        setCurrentCategoryId(route?.params?.categoryId || null);
      }}
      onStateChange={() => {
        const route = navigationRef.getCurrentRoute();
        setCurrentRouteName(route?.name || 'HomeTab');
        setCurrentCategoryId(route?.params?.categoryId || null);
      }}
    >
      <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
        {showDesktopHeader && !['Login', 'Otp', 'ProfileSetup', 'LocationPermission'].includes(currentRouteName) && <DesktopHeader currentRouteName={currentRouteName} navigation={navigationRef} />}
        
        <View style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ flex: 1, width: '100%', maxWidth: maxContentWidth }}>

            <View style={{ flex: 1, width: '100%' }}>
              <RootStack.Navigator screenOptions={{ headerShown: false }}>
                {session && needsProfileSetup ? (
                  <RootStack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
                ) : (
                  <>
                    <RootStack.Screen name="Main" component={MainTabs} />
                    {!session && (
                      <RootStack.Group screenOptions={{ presentation: 'modal' }}>
                        <RootStack.Screen name="Login" component={LoginScreen} />
                        <RootStack.Screen name="Otp" component={OtpScreen} />
                      </RootStack.Group>
                    )}
                    <RootStack.Screen name="LocationPermission" component={LocationPermissionScreen} />
                    <RootStack.Screen name="NotFound" component={NotFoundScreen} />
                  </>
                )}
              </RootStack.Navigator>
            </View>
          </View>
        </View>
      </View>
      <LoginPromptModal navigation={navigationRef} />
    </NavigationContainer>
  );
}
