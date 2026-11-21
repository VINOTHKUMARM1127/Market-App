import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { NavigationContainer, DarkTheme, createNavigationContainerRef } from '@react-navigation/native';
import { useSelector, useDispatch } from 'react-redux';
import { setSession, fetchDeliveryAccount } from '../store/slices/authSlice';
import supabase from '../lib/supabase';
import AuthStack from './AuthStack';
import OnboardingStack from './OnboardingStack';
import DeliveryTabs from './DeliveryTabs';
import SplashScreen from '../screens/auth/SplashScreen';
import PendingApprovalScreen from '../screens/onboarding/PendingApprovalScreen';
import { COLORS, SPACING, FONTS, RADIUS } from '../constants/theme';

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
  const { user, deliveryPartner, loading, error } = useSelector((state) => state.auth);
  const [signOutError, setSignOutError] = useState(null);
  const userId = user?.id;
  const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      dispatch(setSession(session));
    });
    return () => subscription.unsubscribe();
  }, [dispatch]);

  useEffect(() => {
    if (userId) dispatch(fetchDeliveryAccount(userId));
  }, [dispatch, userId]);

  useEffect(() => {
    if (!userId || isExpoGo || Platform.OS === 'web') return;
    let active = true;
    let cleanup;
    import('../lib/pushNotifications').then(async (module) => {
      if (!active) return;
      cleanup = module.setupNotificationListeners(navigationRef);
      if (await module.loadPushSubscription(userId) && active) {
        await module.registerForPushNotificationsAsync(userId);
      }
    }).catch((error) => console.warn('Delivery push notification setup failed:', error));
    return () => { active = false; cleanup?.(); };
  }, [userId, isExpoGo]);

  if (loading) return <SplashScreen />;

  if (!userId) {
    return (
      <NavigationContainer theme={navTheme} ref={navigationRef}>
        <AuthStack />
      </NavigationContainer>
    );
  }

  if (error) {
    async function signOut() {
      const { error } = await supabase.auth.signOut();
      setSignOutError(error ? 'Could not sign out. Try again.' : null);
    }
    return (
      <View style={styles.errorScreen}>
        <Text accessibilityRole="alert" style={styles.errorText}>{signOutError || error}</Text>
        <Pressable accessibilityRole="button" style={styles.retry} onPress={() => {
          setSignOutError(null);
          dispatch(fetchDeliveryAccount(userId));
        }}>
          <Text style={FONTS.semibold}>Retry</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={signOut}>
          <Text style={styles.errorText}>Sign Out</Text>
        </Pressable>
      </View>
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


const styles = StyleSheet.create({
  errorScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl, gap: SPACING.lg, backgroundColor: COLORS.bg },
  errorText: { ...FONTS.medium, color: COLORS.textPrimary, textAlign: 'center' },
  retry: { backgroundColor: COLORS.brand, borderRadius: RADIUS.md, paddingHorizontal: SPACING.xl, paddingVertical: SPACING.md },
});
