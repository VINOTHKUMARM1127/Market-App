import React, { useEffect, useRef } from 'react';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { NavigationContainer, DarkTheme, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSelector, useDispatch } from 'react-redux';
import {
  setSession, setLoading, fetchProfile,
  fetchDeliveryPartner,
} from '../store/slices/authSlice';
import supabase from '../lib/supabase';
import AuthStack from './AuthStack';
import OnboardingStack from './OnboardingStack';
import DeliveryTabs from './DeliveryTabs';
import SplashScreen from '../screens/auth/SplashScreen';
import PendingApprovalScreen from '../screens/onboarding/PendingApprovalScreen';
import { COLORS } from '../constants/theme';

const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef();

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
  const { session, profile, deliveryPartner, loading } =
    useSelector((state) => state.auth);
  const cleanupNotifRef = useRef(null);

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

  const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

  // Setup push notification listeners with navigationRef for deep linking
  useEffect(() => {
    if (!session?.user || isExpoGo) return;

    import('../lib/pushNotifications').then(module => {
      // Clean up any previous listeners
      if (cleanupNotifRef.current) cleanupNotifRef.current();
      cleanupNotifRef.current = module.setupNotificationListeners(navigationRef);
    }).catch(err => console.warn('Push notification listener setup failed:', err));

    return () => {
      if (cleanupNotifRef.current) {
        cleanupNotifRef.current();
        cleanupNotifRef.current = null;
      }
    };
  }, [session?.user?.id, isExpoGo]);

  function loadAllProfiles(userId) {
    dispatch(fetchProfile(userId));
    dispatch(fetchDeliveryPartner(userId));

    // Push notifications are not supported in Expo Go (Android/iOS) on SDK 53+.
    // Only attempt registration in a dev-client or standalone/production build.
    if (isExpoGo) {
      console.log('Skipping push notification registration: running in Expo Go.');
      return;
    }

    import('../lib/pushNotifications').then(async (module) => {
      if (await module.loadPushSubscription(userId)) {
        await module.registerForPushNotificationsAsync(userId);
      }
    }).catch(err => console.warn('Push registration failed:', err));
  }

  if (loading) {
    return <SplashScreen />;
  }

  // Not logged in
  if (!session) {
    return (
      <NavigationContainer theme={navTheme} ref={navigationRef}>
        <AuthStack />
      </NavigationContainer>
    );
  }

  // Logged in but no public.users profile yet (OTP not verified, or profile not created)
  if (!profile) {
    return (
      <NavigationContainer theme={navTheme} ref={navigationRef}>
        <AuthStack />
      </NavigationContainer>
    );
  }

  // 1. Delivery Path
  if (deliveryPartner) {
    if (!deliveryPartner.verified) {
      return (
        <NavigationContainer theme={navTheme} ref={navigationRef}>
          <PendingApprovalScreen status={deliveryPartner.kyc_status} rejectionReason={deliveryPartner.rejection_reason} rejectionReasonType={deliveryPartner.rejection_reason_type} entityType="delivery_partner" />
        </NavigationContainer>
      );
    }
    return (
      <NavigationContainer theme={navTheme} ref={navigationRef}>
        <DeliveryTabs />
      </NavigationContainer>
    );
  }

  // 2. No records yet -> Onboarding
  return (
    <NavigationContainer theme={navTheme} ref={navigationRef}>
      <OnboardingStack />
    </NavigationContainer>
  );
}

