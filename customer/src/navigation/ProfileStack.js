import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import ProfileScreen from '../screens/profile/ProfileScreen';
import AddressesScreen from '../screens/profile/AddressesScreen';
import AddAddressScreen from '../screens/profile/AddAddressScreen';
import SupportScreen from '../screens/profile/SupportScreen';
import LanguageScreen from '../screens/profile/LanguageScreen';
import PrivacySecurityScreen from '../screens/profile/PrivacySecurityScreen';
import PolicyScreen, { policyTitles } from '../screens/profile/PolicyScreen';
import { COLORS } from '../constants/theme';

const Stack = createNativeStackNavigator();

export default function ProfileStack() {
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
      <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile' }} />
      <Stack.Screen name="Addresses" component={AddressesScreen} options={{ title: 'My Addresses' }} />
      <Stack.Screen name="AddAddress" component={AddAddressScreen} options={{ title: 'Add Address' }} />
      <Stack.Screen name="Support" component={SupportScreen} options={{ title: 'Support' }} />
      <Stack.Screen name="Contact" component={SupportScreen} options={{ title: 'Contact' }} />
      {Object.entries(policyTitles).map(([name, title]) => (
        <Stack.Screen key={name} name={name} component={PolicyScreen} options={{ title }} />
      ))}
      <Stack.Screen name="Language" component={LanguageScreen} options={{ title: 'Language' }} />
      <Stack.Screen name="PrivacySecurity" component={PrivacySecurityScreen} options={{ title: 'Privacy & Security' }} />
    </Stack.Navigator>
  );
}
