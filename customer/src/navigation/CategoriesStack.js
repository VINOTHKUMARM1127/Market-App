import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import AllCategoriesScreen from '../screens/categories/AllCategoriesScreen';
import ProductListScreen from '../screens/home/ProductListScreen';
import ProductDetailScreen from '../screens/home/ProductDetailScreen';
import ServiceSubcategoryScreen from '../screens/services/ServiceSubcategoryScreen';
import ServiceRequestScreen from '../screens/services/ServiceRequestScreen';
import ServiceConfirmationScreen from '../screens/services/ServiceConfirmationScreen';
import { COLORS } from '../constants/theme';

const Stack = createNativeStackNavigator();

export default function CategoriesStack() {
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
      <Stack.Screen name="AllCategories" component={AllCategoriesScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ProductList" component={ProductListScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ProductDetail" component={ProductDetailScreen} options={{ title: translate("Product") }} />
      <Stack.Screen name="ServiceSubcategories" component={ServiceSubcategoryScreen} options={({ route }) => ({ title: route.params?.title || translate("Select Service") })} />
      <Stack.Screen name="ServiceRequest" component={ServiceRequestScreen} options={{ title: translate("Request Service") }} />
      <Stack.Screen name="ServiceConfirmation" component={ServiceConfirmationScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
}
