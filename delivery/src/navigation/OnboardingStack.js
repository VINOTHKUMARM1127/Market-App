import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import DeliveryOnboardingScreen from '../screens/onboarding/DeliveryOnboardingScreen';

const Stack = createNativeStackNavigator();

export default function OnboardingStack() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="DeliveryOnboarding" component={DeliveryOnboardingScreen} />
    </Stack.Navigator>
  );
}
