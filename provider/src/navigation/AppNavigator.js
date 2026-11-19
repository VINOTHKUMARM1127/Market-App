import React, { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { NavigationContainer, DefaultTheme, createNavigationContainerRef, getPathFromState } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSelector, useDispatch } from 'react-redux';
import { setSession, fetchAccount } from '../store/slices/authSlice';
import supabase from '../lib/supabase';
import { Alert } from '../lib/alert';
import AuthStack from './AuthStack';
import OnboardingStack from './OnboardingStack';
import SellerTabs from './SellerTabs';
import ScreenStatus from '../components/ScreenStatus';
import SplashScreen from '../screens/auth/SplashScreen';
import PendingApprovalScreen from '../screens/onboarding/PendingApprovalScreen';
import { COLORS } from '../constants/theme';

const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef();

const profileRoutes = { screens: { Profile: 'profile', BusinessProfile: 'business', Notifications: 'notifications' } };
const linkRoutes = {
  auth: { Login: 'login', Otp: 'verify' },
  setup: { SellerOnboarding: 'setup', ServiceProviderOnboarding: 'setup/services' },
  pending: { Approval: 'approval' },
  seller: {
    DashTab: { screens: { SellerDashboard: '', Commission: 'commission' } },
    OrdersTab: { screens: { OrderList: 'orders', OrderDetail: 'orders/:orderId' } },
    InventoryTab: { screens: { Inventory: 'inventory', AddProduct: 'inventory/add', RequestProduct: 'inventory/request', MyProductRequests: 'inventory/requests' } },
    ProfileTab: profileRoutes,
  },
  services: { DashTab: 'jobs', ProfileTab: { screens: { Profile: 'profile', Notifications: 'notifications' } } },
};

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: COLORS.brandDark,
    background: COLORS.bg,
    card: COLORS.surface,
    text: COLORS.textPrimary,
    border: COLORS.border,
    notification: COLORS.danger,
  },
};

export default function AppNavigator() {
  const dispatch = useDispatch();
  const { user, profile, store, serviceProvider, loading, error } = useSelector((state) => state.auth);
  const userId = user?.id;
  const isWeb = Platform.OS === 'web';
  const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      dispatch(setSession(session));
    });
    return () => subscription.unsubscribe();
  }, [dispatch]);

  useEffect(() => {
    if (userId) dispatch(fetchAccount(userId));
  }, [dispatch, userId]);

  useEffect(() => {
    if (!userId || isExpoGo || isWeb) return;
    let active = true;
    let cleanup;
    import('../lib/pushNotifications').then(async (module) => {
      if (!active) return;
      cleanup = module.setupNotificationListeners(navigationRef);
      if (await module.loadPushSubscription(userId) && active) {
        await module.registerForPushNotificationsAsync(userId);
      }
    }).catch((error) => console.warn('Unable to set up push notifications', error));
    return () => {
      active = false;
      cleanup?.();
    };
  }, [userId, isExpoGo, isWeb]);

  if (loading) return <SplashScreen />;

  const wrongRole = profile && !['customer', 'store_owner'].includes(profile.role);
  if (userId && (error || wrongRole)) {
    async function signOut() {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) Alert.alert('Unable to sign out', signOutError.message);
    }
    return (
      <View style={styles.status}>
        <ScreenStatus message={wrongRole ? 'Use a seller or service provider email to continue.' : error}
          onRetry={wrongRole ? signOut : () => dispatch(fetchAccount(userId))}
          retryLabel={wrongRole ? 'Sign Out' : 'Retry'}
        />
        {!wrongRole && <ScreenStatus message="Need to switch accounts?" onRetry={signOut} retryLabel="Sign Out" />}
      </View>
    );
  }

  const registration = store || serviceProvider;
  const needsServices = !store && serviceProvider?.status === 'pending' &&
    serviceProvider.service_provider_categories?.length === 0;
  let page = 'auth';
  if (userId) {
    if (!registration || needsServices) page = 'setup';
    else if (registration.status !== 'approved') page = 'pending';
    else page = store ? 'seller' : 'services';
  }

  let screens = linkRoutes[page];
  if (page === 'seller' && store.fulfillment_mode !== 'self_fulfilled') {
    screens = { ...screens };
    delete screens.InventoryTab;
  }
  const linking = isWeb ? {
    prefixes: [window.location.origin],
    config: { screens },
    getPathFromState(state, options) {
      const path = getPathFromState(state, options);
      if (page === 'auth') return path.split('?')[0];
      return path;
    },
  } : undefined;

  return (
    <NavigationContainer key={`${userId || 'guest'}-${page}`} theme={navTheme} ref={navigationRef} linking={linking}>
      {page === 'auth' ? <AuthStack />
        : page === 'setup' ? <OnboardingStack resumeServices={needsServices} />
        : page === 'pending' ? (
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Approval">
              {() => <PendingApprovalScreen status={registration.status}
                rejectionReason={registration.rejection_reason}
                entityType={store ? 'store' : 'service_provider'} />}
            </Stack.Screen>
          </Stack.Navigator>
        ) : <SellerTabs />}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  status: { flex: 1, justifyContent: 'center' },
});
