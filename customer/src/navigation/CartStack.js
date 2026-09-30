import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import CartScreen from '../screens/cart/CartScreen';
import CheckoutScreen from '../screens/cart/CheckoutScreen';
import PaymentScreen from '../screens/cart/PaymentScreen';
import OrderConfirmationScreen from '../screens/cart/OrderConfirmationScreen';
import PaymentPendingScreen from '../screens/cart/PaymentPendingScreen';
import AddAddressScreen from '../screens/profile/AddAddressScreen';
import { COLORS } from '../constants/theme';

const Stack = createNativeStackNavigator();

export default function CartStack() {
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
      <Stack.Screen name="Cart" component={CartScreen} options={{ title: 'Cart' }} />
      <Stack.Screen name="Checkout" component={CheckoutScreen} options={{ title: 'Checkout' }} />
      <Stack.Screen name="Payment" component={PaymentScreen} options={{ title: 'Payment', headerShown: false }} />
      <Stack.Screen name="PaymentPending" component={PaymentPendingScreen} options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="OrderConfirmation" component={OrderConfirmationScreen} options={{ headerShown: false }} />
      <Stack.Screen name="AddAddress" component={AddAddressScreen} options={{ title: 'Add Address' }} />
    </Stack.Navigator>
  );
}
