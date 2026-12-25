import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import OrdersScreen from '../screens/orders/OrdersScreen';
import OrderDetailScreen from '../screens/orders/OrderDetailScreen';
import OrderTrackingScreen from '../screens/orders/OrderTrackingScreen';
import NotificationsScreen from '../screens/orders/NotificationsScreen';
import ReviewScreen from '../screens/profile/ReviewScreen';
import { COLORS } from '../constants/theme';

const Stack = createNativeStackNavigator();

export default function OrdersStack() {
  useCustomerLanguage();
  const { showDesktopHeader } = useResponsiveLayout();

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: COLORS.surface, elevation: 0, shadowOpacity: 0 },
        headerTintColor: COLORS.textPrimary,
        headerTitleStyle: { fontWeight: '600', fontSize: 16 },
        cardStyle: { backgroundColor: COLORS.bg },
        headerShown: !showDesktopHeader,
      }}
    >
      <Stack.Screen name="Orders" component={OrdersScreen} options={{ title: translate("My Orders") }} />
      <Stack.Screen name="OrderDetail" component={OrderDetailScreen} options={{ title: translate("Order Details") }} />
      <Stack.Screen name="OrderTracking" component={OrderTrackingScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: translate("Notifications") }} />
      <Stack.Screen name="Review" component={ReviewScreen} options={{ title: translate("Rate Order") }} />
    </Stack.Navigator>
  );
}
