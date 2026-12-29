import { nanoid } from '@reduxjs/toolkit';
import React, { useEffect, useRef, useCallback } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppState, useWindowDimensions } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSelector, useDispatch } from 'react-redux';
import { COLORS, SHADOWS } from '../constants/theme';
import { Home, PackageSearch, Wallet, User } from '../constants/icons';
import AnimatedTabIcon from '../components/AnimatedTabIcon';
import supabase from '../lib/supabase';
import { fetchActiveAssignment, fetchDeliveryHistory } from '../store/slices/deliverySlice';
import { fetchDeliveryPartner } from '../store/slices/authSlice';
import Constants, { ExecutionEnvironment } from 'expo-constants';

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

// Delivery screens
import DeliveryDashboardScreen from '../screens/delivery/DeliveryDashboardScreen';
import DeliveryPreferencesScreen from '../screens/delivery/DeliveryPreferencesScreen';
import AvailableOrdersScreen from '../screens/delivery/AvailableOrdersScreen';
import AcceptOrderScreen from '../screens/delivery/AcceptOrderScreen';
import ActiveDeliveryScreen from '../screens/delivery/ActiveDeliveryScreen';
import OtpConfirmScreen from '../screens/delivery/OtpConfirmScreen';
import EarningsScreen from '../screens/delivery/EarningsScreen';

// Shared screens
import ProfileScreen from '../screens/shared/ProfileScreen';
import NotificationsScreen from '../screens/shared/NotificationsScreen';

const Tab = createBottomTabNavigator();
const DashStack = createNativeStackNavigator();
const OrderStack = createNativeStackNavigator();
const EarnStack = createNativeStackNavigator();
const ProfStack = createNativeStackNavigator();

function DashboardStack() {
  return (
    <DashStack.Navigator screenOptions={{ headerShown: false }}>
      <DashStack.Screen name="DeliveryDashboard" component={DeliveryDashboardScreen} />
      <DashStack.Screen name="DeliveryPreferences" component={DeliveryPreferencesScreen} />
      <DashStack.Screen name="ActiveDelivery" component={ActiveDeliveryScreen} />
      <DashStack.Screen name="OtpConfirm" component={OtpConfirmScreen} />
      <DashStack.Screen name="Notifications" component={NotificationsScreen} />
    </DashStack.Navigator>
  );
}

function AvailableOrdersStack() {
  return (
    <OrderStack.Navigator screenOptions={{ headerShown: false }}>
      <OrderStack.Screen name="AvailableOrders" component={AvailableOrdersScreen} />
      <OrderStack.Screen name="AcceptOrder" component={AcceptOrderScreen} />
    </OrderStack.Navigator>
  );
}

function EarningsStack() {
  return (
    <EarnStack.Navigator screenOptions={{ headerShown: false }}>
      <EarnStack.Screen name="Earnings" component={EarningsScreen} />
    </EarnStack.Navigator>
  );
}

function ProfileStack() {
  return (
    <ProfStack.Navigator screenOptions={{ headerShown: false }}>
      <ProfStack.Screen name="Profile" component={ProfileScreen} />
    </ProfStack.Navigator>
  );
}

export default function DeliveryTabs() {
  const insets = useSafeAreaInsets();
  const { fontScale, width } = useWindowDimensions();
  const labelSize = Math.min(11 * Math.max(fontScale, 1), (width / 4 - 8) / 4.6);
  const labelHeight = Math.ceil(labelSize * 1.35);
  const dispatch = useDispatch();
  const { deliveryPartner, profile } = useSelector((state) => state.auth);
  const partnerId = deliveryPartner?.id;
  const profileId = profile?.id;

  // Debounce timer ref
  const debounceRef = useRef(null);

  const debouncedFetch = useCallback(() => {
    if (!partnerId) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      dispatch(fetchActiveAssignment(partnerId));
      dispatch(fetchDeliveryHistory(partnerId));
    }, 800);
  }, [partnerId, dispatch]);

  // 1. Realtime subscription on delivery_assignments filtered to this partner
  useEffect(() => {
    if (!partnerId) return;

    let reconnectTimer = null;
    let currentChannel = null;
    let isCleaned = false;

    function createSubscription() {
      if (isCleaned) return;

      currentChannel = supabase
        .channel(`assignment-sync-${partnerId}-${nanoid()}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'delivery_assignments',
            filter: `partner_id=eq.${partnerId}`,
          },
          () => debouncedFetch()
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'delivery_assignments',
            filter: `partner_id=eq.${partnerId}`,
          },
          (payload) => {
            // If the assignment was cancelled, clear state and show message
            if (payload.new?.status === 'cancelled') {
              dispatch(fetchActiveAssignment(partnerId)).then((action) => {
                if (!action.payload) {
                  // Assignment was cleared - the dashboard will show "No active deliveries"
                }
              });
              dispatch(fetchDeliveryHistory(partnerId));
            } else {
              debouncedFetch();
            }
          }
        )
        .subscribe((status) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            console.warn(`Assignment realtime channel ${status}, scheduling reconnect...`);
            // Clean up the broken channel
            if (currentChannel) {
              supabase.removeChannel(currentChannel);
              currentChannel = null;
            }
            // Reconnect after a brief delay
            clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(() => {
              createSubscription();
            }, 3000);
          } else if (status === 'SUBSCRIBED') {
            console.log('Assignment realtime channel connected');
            // Fetch latest data on reconnect to catch anything missed
            debouncedFetch();
          }
        });
    }

    createSubscription();

    return () => {
      isCleaned = true;
      clearTimeout(debounceRef.current);
      clearTimeout(reconnectTimer);
      if (currentChannel) {
        supabase.removeChannel(currentChannel);
      }
    };
  }, [partnerId, debouncedFetch]);

  // 2. Realtime subscription on partner's own delivery_partners row
  //    to detect when auto-offline job or admin changes their status
  useEffect(() => {
    if (!partnerId || !profileId) return;

    const channel = supabase
      .channel(`partner-state-sync-${partnerId}-${nanoid()}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'delivery_partners',
          filter: `id=eq.${partnerId}`,
        },
        () => {
          // Refetch the full partner row to update Redux state
          dispatch(fetchDeliveryPartner(profileId));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [partnerId, profileId, dispatch]);

  // 3. AppState listener - refetch when app comes to foreground
  useEffect(() => {
    if (!partnerId || !profileId) return;

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        debouncedFetch();
        // Also sync partner online status on foreground
        dispatch(fetchDeliveryPartner(profileId));
      }
    });

    return () => subscription.remove();
  }, [partnerId, profileId, debouncedFetch, dispatch]);

  // 4. Push notification listeners - replace console-log-only handlers
  useEffect(() => {
    if (!partnerId || isExpoGo) return;

    let notificationsModule;
    let notificationListener;
    let responseListener;
    let cancelled = false;

    import('expo-notifications').then((Notifications) => {
      if (cancelled) return;
      notificationsModule = Notifications;
      notificationListener = Notifications.addNotificationReceivedListener(() => {
        debouncedFetch();
      });
      responseListener = Notifications.addNotificationResponseReceivedListener(() => {
        debouncedFetch();
      });
    });

    return () => {
      cancelled = true;
      if (notificationsModule && notificationListener) {
        notificationsModule.removeNotificationSubscription(notificationListener);
      }
      if (notificationsModule && responseListener) {
        notificationsModule.removeNotificationSubscription(responseListener);
      }
    };
  }, [partnerId, debouncedFetch, isExpoGo]);

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarLabelPosition: 'below-icon',
        tabBarItemStyle: { flex: 1, minWidth: 0, justifyContent: 'center' },
        tabBarIconStyle: { height: 32, minHeight: 32, width: 46, flexShrink: 0, marginBottom: 3 },
        tabBarAllowFontScaling: false, // fontScale applied to both label and bar height above
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          height: 58 + labelHeight + insets.bottom,
          paddingBottom: insets.bottom + 6,
          paddingTop: 6,
          backgroundColor: COLORS.surface,
          borderTopWidth: 0,
          ...SHADOWS.md,
        },
        tabBarActiveTintColor: COLORS.brand,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarLabelStyle: { fontSize: labelSize, lineHeight: labelHeight, textAlign: 'center', fontWeight: '600' },
      }}
    >
      <Tab.Screen
        name="DashTab"
        component={DashboardStack}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon focused={focused} color={color} IconComponent={Home} />
          )
        }}
      />
      <Tab.Screen
        name="OrdersTab"
        component={AvailableOrdersStack}
        options={{
          tabBarLabel: 'Orders',
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon focused={focused} color={color} IconComponent={PackageSearch} />
          )
        }}
      />
      <Tab.Screen
        name="EarningsTab"
        component={EarningsStack}
        options={{
          tabBarLabel: 'Earnings',
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon focused={focused} color={color} IconComponent={Wallet} />
          )
        }}
      />
      <Tab.Screen
        name="ProfileTab"
        component={ProfileStack}
        options={{
          tabBarLabel: 'Profile',
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon focused={focused} color={color} IconComponent={User} />
          )
        }}
      />
    </Tab.Navigator>
  );
}
