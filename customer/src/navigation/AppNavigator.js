import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React, { useEffect, useState } from 'react';
import { ProfileSkeleton } from '../screens/profile/ProfileScreen';
import { Text, TouchableOpacity, View, Platform, StyleSheet } from 'react-native';
import { NavigationContainer, DefaultTheme, getPathFromState, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { authScreen, intentKey, nativeCallback, processCallback, takeReturnPath, webCallback } from '../lib/oauth';
import * as Linking from 'expo-linking';
import { useSelector, useDispatch, useStore } from 'react-redux';
import { setSession, setLoading, fetchProfile, clearAuth, hideLoginPrompt, accountCheckFailed } from '../store/slices/authSlice';
import { fetchSections } from '../store/slices/themeSlice';
import { fetchWishlist, toggleWishlist } from '../store/slices/wishlistSlice';
import { fetchCart, addToCartWithSync } from '../store/slices/cartSlice';
import supabase, { SecureStoreAdapter } from '../lib/supabase';
import { showAlert } from '../lib/alert';
import { withTimeout } from '../lib/fetchWithTimeout';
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
  prefixes: [prefix, 'https://door2life.in', 'https://market-app-customer.vercel.app'],
  config: {
    screens: {
      // Auth Routes
      Login: 'login',
      Signup: 'signup',
      Otp: 'otp',
      ProfileSetup: 'profile-setup',
      
      // Main Routes
      Main: {
        path: '',
        screens: {
          HomeTab: {
            path: '',
            initialRouteName: 'Home',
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
              Notifications: 'notifications',
              OrderDetail: 'orders/:orderId',
              OrderTracking: 'orders/:orderId/track',
              Review: 'review/:orderId',
            }
          },
          ProfileTab: {
            screens: {
              Profile: 'profile',
              MyReviews: 'my-reviews',
              Addresses: 'addresses',
              AddAddress: 'addresses/new',
              Support: 'support',
              Contact: 'contact',
              PrivacySecurity: 'privacy-security',
              Privacy: 'privacy',
              Terms: 'terms',
              RefundPolicy: 'refund-policy',
              Shipping: 'shipping',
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
      const title = options?.title || (routeName !== 'Home' && routeName !== 'HomeTab' ? routeName : translate("Home"));
      return title ? `${title} | Door2Life` : 'Door2Life';
    }
  }
};

const linking = Platform.OS === 'web' ? webLinkingConfig : undefined;

export default function AppNavigator() {
  useCustomerLanguage();
  const dispatch = useDispatch();
  const store = useStore();
  const { session, profile, loading, error: profileError } = useSelector((state) => state.auth);
  const { showDesktopHeader, maxContentWidth } = useResponsiveLayout();
  const navigationRef = useNavigationContainerRef();
  const [currentRouteName, setCurrentRouteName] = useState('HomeTab');
  const [currentCategoryId, setCurrentCategoryId] = useState(null);
  const [checkingLink, setCheckingLink] = useState(true);
  const [initialScreen, setInitialScreen] = useState('Main');
  const authEntry = React.useRef('Login');
  useEffect(() => {
    const exchange = code => supabase.auth.exchangeCodeForSession(code);
    const report = message => showAlert(translate("Continue with Google"), translate(message));
    if (Platform.OS === 'web') {
      const callback = webCallback(window.location);
      if (!callback) {
        setCheckingLink(false);
        return;
      }
      try {
        authEntry.current = authScreen(sessionStorage.getItem(intentKey));
        sessionStorage.removeItem(intentKey);
      } catch { /* Default to Login when session storage is unavailable. */ }
      const retry = authEntry.current === 'Signup' ? '/signup' : '/login';
      // Consume query and fragment before React Navigation interprets the path.
      window.history.replaceState(null, '', retry);
      processCallback(callback.url, callback.target, exchange, report).then(ok => {
        if (!ok) takeReturnPath();
        if (ok || store.getState().auth.session) window.history.replaceState(null, '', '/');
        setCheckingLink(false);
      });
      return;
    }
    const receive = url => processCallback(url, nativeCallback, exchange, report);
    const listener = Linking.addEventListener('url', e => receive(e.url));
    Linking.getInitialURL().then(async url => {
      if (url?.split(/[?#]/)[0] !== nativeCallback) return;
      authEntry.current = authScreen(await SecureStoreAdapter.getItem(intentKey).catch(() => null));
      const ok = await receive(url);
      if (!ok) setInitialScreen(authEntry.current);
      await SecureStoreAdapter.removeItem(intentKey);
    }).catch(() => setInitialScreen('Login')).finally(() => setCheckingLink(false));
    return () => listener.remove();
  }, [store]);
  const loadedUserId = React.useRef(null);
  const retryAccount = React.useRef(null);
  const accountLoad = React.useRef(null);

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, newSession) => {
        const user = newSession?.user;
        dispatch(setSession(newSession));
        if (!user) {
          loadedUserId.current = null;
          retryAccount.current = null;
          accountLoad.current = null;
          if (event === 'SIGNED_OUT') {
            if (Platform.OS === 'web') takeReturnPath();
            dispatch(clearAuth());
          }
          else dispatch(setLoading(false));
          return;
        }

        const sameSession = () => active && store.getState().auth.user?.id === user.id;
        if (event === 'TOKEN_REFRESHED') {
          setTimeout(() => { if (sameSession()) dispatch(fetchWishlist(user.id)); }, 0);
          return;
        }
        if (event !== 'SIGNED_IN' && event !== 'INITIAL_SESSION') return;

        async function loadUserData() {
          if (!sameSession() || accountLoad.current?.userId === user.id) return;
          const attempt = { userId: user.id };
          accountLoad.current = attempt;
          try {
            if (loadedUserId.current !== user.id || store.getState().auth.error) {
              // The first identity can be email even when Google issued this session.
              const { data: conflict, error } = user.email
                ? await withTimeout(supabase.rpc('check_email_conflict', {
                    p_email: user.email, p_attempted_role: 'customer',
                  }), 8000).catch(() => ({ error: true }))
                : { error: true };
              if (!sameSession() || accountLoad.current !== attempt) return;
              if (error || conflict !== null) {
                if (typeof conflict === 'string' && conflict) {
                  if (Platform.OS === 'web') {
                    window.history.replaceState(null, '', authEntry.current === 'Signup' ? '/signup' : '/login');
                  } else setInitialScreen(authEntry.current);
                  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
                  showAlert(translate("Sign-in failed"), conflict);
                }
                if (sameSession()) dispatch(accountCheckFailed(translate("Cannot verify this account. Please try again.")));
                return;
              }
              const result = await dispatch(fetchProfile(user.id));
              if (!sameSession() || !fetchProfile.fulfilled.match(result)) return;
              loadedUserId.current = user.id;
              await Promise.all([dispatch(fetchWishlist(user.id)), dispatch(fetchCart(user.id))]);
              if (!sameSession()) return;
            }

            const pending = store.getState().auth.loginPrompt?.pending;
            if (pending?.type === 'wishlist' && pending.productId) {
              dispatch(toggleWishlist({ userId: user.id, productId: pending.productId, wasWishlisted: false }));
            } else if (pending?.type === 'cart' && pending.item) {
              dispatch(addToCartWithSync({ userId: user.id, item: pending.item }));
            }
            if (pending) dispatch(hideLoginPrompt());

            if (Platform.OS === 'web' && event === 'SIGNED_IN') {
              const redirect = takeReturnPath();
              if (redirect && store.getState().auth.profile?.name) window.location.replace(redirect);
            }
          } finally {
            if (accountLoad.current === attempt) accountLoad.current = null;
          }
        }

        retryAccount.current = loadUserData;
        setTimeout(async () => {
          if (!sameSession()) return;
          await loadUserData();
        }, 0);
      }
    );

    // Load sections for theming
    dispatch(fetchSections());

    return () => { active = false; subscription.unsubscribe(); };
  }, [dispatch, store]);

  const [minDone, setMinDone] = useState(Platform.OS === 'web');
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const t = setTimeout(() => setMinDone(true), 1500);
    return () => clearTimeout(t);
  }, []);

  if (checkingLink || loading || !minDone) {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && /^\/profile\/?$/.test(window.location.pathname)) {
      return <ProfileSkeleton />;
    }
    return <SplashScreen />;
  }

  if (session && profileError && !profile) {
    return (
      <View style={profileStatus.container}>
        <Text accessibilityRole="header" style={profileStatus.title}>{translate("Could not load your account")}</Text>
        <Text style={profileStatus.text}>{profileError}</Text>
        <TouchableOpacity accessibilityRole="button" style={profileStatus.button} onPress={() => retryAccount.current?.()}>
          <Text style={profileStatus.buttonText}>{translate("Retry")}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" onPress={async () => {
          const { error } = await supabase.auth.signOut({ scope: 'local' });
          if (error) showAlert(translate("Could not sign out"), translate("Please try again."));
        }}>
          <Text style={profileStatus.signOut}>{translate("Sign out")}</Text>
        </TouchableOpacity>
      </View>
    );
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
        {showDesktopHeader && !['Login', 'Signup', 'Otp', 'ProfileSetup', 'LocationPermission'].includes(currentRouteName) && <DesktopHeader currentRouteName={currentRouteName} navigation={navigationRef} />}
        
        <View style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ flex: 1, width: '100%', maxWidth: maxContentWidth }}>

            <View style={{ flex: 1, width: '100%' }}>
              <RootStack.Navigator initialRouteName={needsProfileSetup ? 'ProfileSetup' : session ? 'Main' : initialScreen} screenOptions={{ headerShown: false }}>
                {session && needsProfileSetup ? (
                  <RootStack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
                ) : (
                  <>
                    <RootStack.Screen name="Main" component={MainTabs} />
                    {!session && (
                      <RootStack.Group screenOptions={{ presentation: 'modal' }}>
                        <RootStack.Screen name="Login" component={LoginScreen} />
                        <RootStack.Screen name="Signup" component={LoginScreen} />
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

const profileStatus = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: COLORS.bg },
  title: { fontSize: 22, fontWeight: '700', color: COLORS.textPrimary, textAlign: 'center' },
  text: { color: COLORS.textSecondary, textAlign: 'center' },
  button: { borderRadius: 12, paddingHorizontal: 24, paddingVertical: 12, backgroundColor: COLORS.brandDark },
  buttonText: { color: COLORS.white, fontWeight: '600' },
  signOut: { color: COLORS.brandDark, padding: 10 },
});
