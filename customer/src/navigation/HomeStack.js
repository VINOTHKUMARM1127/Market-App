import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import HomeScreen from '../screens/home/HomeScreen';
import CategoryScreen from '../screens/home/CategoryScreen';
import SearchScreen from '../screens/home/SearchScreen';
import StoreListScreen from '../screens/home/StoreListScreen';
import StoreDetailScreen from '../screens/home/StoreDetailScreen';
import ProductDetailScreen from '../screens/home/ProductDetailScreen';
import ProductListScreen from '../screens/home/ProductListScreen';
import WishlistScreen from '../screens/home/WishlistScreen';
import ServiceCategoryScreen from '../screens/services/ServiceCategoryScreen';
import ServiceSubcategoryScreen from '../screens/services/ServiceSubcategoryScreen';
import ServiceRequestScreen from '../screens/services/ServiceRequestScreen';
import ServiceConfirmationScreen from '../screens/services/ServiceConfirmationScreen';
import NotFoundScreen from '../screens/auth/NotFoundScreen';
import { COLORS } from '../constants/theme';

const Stack = createNativeStackNavigator();

export default function HomeStack() {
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
      <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Category" component={CategoryScreen} options={({ route }) => ({ title: route.params?.name || 'Category' })} />
      <Stack.Screen name="Search" component={SearchScreen} options={{ title: 'Search' }} />
      <Stack.Screen name="StoreList" component={StoreListScreen} options={{ title: 'Stores' }} />
      <Stack.Screen name="StoreDetail" component={StoreDetailScreen} options={({ route }) => ({ title: route.params?.name || 'Store' })} />
      <Stack.Screen name="ProductDetail" component={ProductDetailScreen} options={{ title: 'Product' }} />
      <Stack.Screen name="ProductList" component={ProductListScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Wishlist" component={WishlistScreen} options={{ title: 'Wishlist' }} />
      <Stack.Screen name="ServiceCategories" component={ServiceCategoryScreen} options={{ title: 'Services' }} />
      <Stack.Screen name="ServiceSubcategories" component={ServiceSubcategoryScreen} options={({ route }) => ({ title: route.params?.category?.name || 'Select Service' })} />
      <Stack.Screen name="ServiceRequest" component={ServiceRequestScreen} options={{ title: 'Request Service' }} />
      <Stack.Screen name="ServiceConfirmation" component={ServiceConfirmationScreen} options={{ headerShown: false }} />
      <Stack.Screen name="NotFound" component={NotFoundScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
}
