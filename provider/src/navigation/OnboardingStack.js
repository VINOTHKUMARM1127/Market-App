import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import SellerOnboardingScreen from '../screens/onboarding/SellerOnboardingScreen';
import ServiceProviderOnboardingScreen from '../screens/onboarding/ServiceProviderOnboardingScreen';
import DeliveryOnboardingScreen from '../screens/onboarding/DeliveryOnboardingScreen';

const Stack = createNativeStackNavigator();

export default function OnboardingStack({ role }) {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
      }}
    >
      {role === 'store_owner' ? (
        <>
          <Stack.Screen name="SellerOnboarding" component={SellerOnboardingScreen} />
          <Stack.Screen name="ServiceProviderOnboarding" component={ServiceProviderOnboardingScreen} />
        </>
      ) : (
        <Stack.Screen name="DeliveryOnboarding" component={DeliveryOnboardingScreen} />
      )}
    </Stack.Navigator>
  );
}
