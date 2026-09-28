import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import SellerOnboardingScreen from '../screens/onboarding/SellerOnboardingScreen';
import ServiceProviderOnboardingScreen from '../screens/onboarding/ServiceProviderOnboardingScreen';

const Stack = createNativeStackNavigator();

export default function OnboardingStack() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="SellerOnboarding" component={SellerOnboardingScreen} />
      <Stack.Screen name="ServiceProviderOnboarding" component={ServiceProviderOnboardingScreen} />
    </Stack.Navigator>
  );
}
