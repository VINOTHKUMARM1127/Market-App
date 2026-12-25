import { useLanguage } from '../lib/language';
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import MyReviewsScreen from '../screens/profile/MyReviewsScreen';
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
  const { t } = useLanguage();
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
      <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: t('Profile') }} />
      <Stack.Screen name="MyReviews" component={MyReviewsScreen} options={{ title: t('My Reviews') }} />
      <Stack.Screen name="Addresses" component={AddressesScreen} options={{ title: t('My Addresses') }} />
      <Stack.Screen name="AddAddress" component={AddAddressScreen} options={{ title: t('Add Address') }} />
      <Stack.Screen name="Support" component={SupportScreen} options={{ title: t('Support') }} />
      <Stack.Screen name="Contact" component={SupportScreen} options={{ title: t('Contact') }} />
      {Object.entries(policyTitles).map(([name, title]) => (
        <Stack.Screen key={name} name={name} component={PolicyScreen} options={{ title: t(title) }} />
      ))}
      <Stack.Screen name="Language" component={LanguageScreen} options={{ title: t('Language') }} />
      <Stack.Screen name="PrivacySecurity" component={PrivacySecurityScreen} options={{ title: t('Privacy & Security') }} />
    </Stack.Navigator>
  );
}
