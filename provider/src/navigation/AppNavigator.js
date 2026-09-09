import React, { useEffect } from 'react';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSelector, useDispatch } from 'react-redux';
import {
  setSession, setLoading, fetchProfile,
  fetchStore, fetchDeliveryPartner, fetchServiceProvider,
} from '../store/slices/authSlice';
import supabase from '../lib/supabase';
import AuthStack from './AuthStack';
import OnboardingStack from './OnboardingStack';
import SellerTabs from './SellerTabs';
import DeliveryTabs from './DeliveryTabs';
import SplashScreen from '../screens/auth/SplashScreen';
import PendingApprovalScreen from '../screens/onboarding/PendingApprovalScreen';
import RoleSelectScreen from '../screens/auth/RoleSelectScreen';
import { COLORS } from '../constants/theme';

const Stack = createNativeStackNavigator();

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: COLORS.brand,
    background: COLORS.bg,
    card: COLORS.surface,
    text: COLORS.textPrimary,
    border: COLORS.border,
    notification: COLORS.danger,
  },
};

export default function AppNavigator() {
  const dispatch = useDispatch();
  const { session, profile, store, deliveryPartner, serviceProvider, targetRole, loading } =
    useSelector((state) => state.auth);

  useEffect(() => {
    // Check initial session
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      dispatch(setSession(s));
      if (s?.user) {
        loadAllProfiles(s.user.id);
      }
      dispatch(setLoading(false));
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        dispatch(setSession(newSession));
        if (newSession?.user) {
          loadAllProfiles(newSession.user.id);
        }
      }
    );

    return () => subscription.unsubscribe();
  }, [dispatch]);

  function loadAllProfiles(userId) {
    dispatch(fetchProfile(userId));
    dispatch(fetchStore(userId));
    dispatch(fetchDeliveryPartner(userId));
    dispatch(fetchServiceProvider(userId));
    
    // Register for push notifications
    import('../lib/pushNotifications').then(module => {
      module.registerForPushNotificationsAsync(userId);
    }).catch(err => console.warn('Push registration failed:', err));
  }

  if (loading) {
    return <SplashScreen />;
  }

  // Not logged in
  if (!session) {
    return (
      <NavigationContainer theme={navTheme}>
        <AuthStack />
      </NavigationContainer>
    );
  }

  // Logged in but no public.users profile yet (OTP not verified, or profile not created)
  if (!profile) {
    return (
      <NavigationContainer theme={navTheme}>
        <AuthStack />
      </NavigationContainer>
    );
  }

  // 1. Business World Path
  if (store || serviceProvider) {
    if (store && store.status !== 'approved') {
      return (
        <NavigationContainer theme={navTheme}>
          <PendingApprovalScreen status={store.status} rejectionReason={store.rejection_reason} entityType="store" />
        </NavigationContainer>
      );
    }
    if (!store && serviceProvider && serviceProvider.status !== 'approved') {
      return (
        <NavigationContainer theme={navTheme}>
          <PendingApprovalScreen status={serviceProvider.status} rejectionReason={serviceProvider.rejection_reason} entityType="service_provider" />
        </NavigationContainer>
      );
    }
    return (
      <NavigationContainer theme={navTheme}>
        <SellerTabs />
      </NavigationContainer>
    );
  }

  // 2. Consumer World (Delivery) Path
  if (deliveryPartner) {
    if (!deliveryPartner.verified) {
      return (
        <NavigationContainer theme={navTheme}>
          <PendingApprovalScreen status={deliveryPartner.kyc_status} rejectionReason={deliveryPartner.rejection_reason} rejectionReasonType={deliveryPartner.rejection_reason_type} entityType="delivery_partner" />
        </NavigationContainer>
      );
    }
    return (
      <NavigationContainer theme={navTheme}>
        <DeliveryTabs />
      </NavigationContainer>
    );
  }

  // 3. No records in either world yet -> Onboarding
  // Determine role based on what they just selected at login.
  // If no targetRole is set (e.g. app restart or migrated customer), ask them to pick!
  if (!targetRole) {
    return (
      <NavigationContainer theme={navTheme}>
        <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
          <Stack.Screen name="RoleSelect" component={RoleSelectScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    );
  }

  return (
    <NavigationContainer theme={navTheme}>
      <OnboardingStack role={targetRole} />
    </NavigationContainer>
  );
}
