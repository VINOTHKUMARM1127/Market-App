import React from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSelector } from 'react-redux';
import { COLORS } from '../constants/theme';
import { LayoutDashboard, ClipboardList, Boxes, User } from '../constants/icons';
import AnimatedTabIcon from '../components/AnimatedTabIcon';

// Seller screens
import SellerDashboardScreen from '../screens/seller/SellerDashboardScreen';
import OrderListScreen from '../screens/seller/OrderListScreen';
import OrderDetailScreen from '../screens/seller/OrderDetailScreen';
import InventoryScreen from '../screens/seller/InventoryScreen';
import AddProductScreen from '../screens/seller/AddProductScreen';
import RequestProductScreen from '../screens/seller/RequestProductScreen';
import MyProductRequestsScreen from '../screens/seller/MyProductRequestsScreen';
import BusinessProfileScreen from '../screens/seller/BusinessProfileScreen';
import CommissionScreen from '../screens/seller/CommissionScreen';
import ServiceProviderDashboardScreen from '../screens/seller/ServiceProviderDashboardScreen';

// Shared screens
import ProfileScreen from '../screens/shared/ProfileScreen';
import NotificationsScreen from '../screens/shared/NotificationsScreen';

const Tab = createBottomTabNavigator();
const DashStack = createNativeStackNavigator();
const OrderStack = createNativeStackNavigator();
const InvStack = createNativeStackNavigator();
const ProfStack = createNativeStackNavigator();

function DashboardStack() {
  return (
    <DashStack.Navigator screenOptions={{ headerShown: false }}>
      <DashStack.Screen name="SellerDashboard" component={SellerDashboardScreen} />
      <DashStack.Screen name="Commission" component={CommissionScreen} />
    </DashStack.Navigator>
  );
}

function OrdersStack() {
  return (
    <OrderStack.Navigator screenOptions={{ headerShown: false }}>
      <OrderStack.Screen name="OrderList" component={OrderListScreen} />
      <OrderStack.Screen name="OrderDetail" component={OrderDetailScreen} />
    </OrderStack.Navigator>
  );
}

function InventoryStack() {
  return (
    <InvStack.Navigator screenOptions={{ headerShown: false }}>
      <InvStack.Screen name="Inventory" component={InventoryScreen} />
      <InvStack.Screen 
        name="AddProduct" 
        component={AddProductScreen}
        options={{ presentation: 'modal', animation: 'slide_from_bottom' }} 
      />
      <InvStack.Screen 
        name="RequestProduct" 
        component={RequestProductScreen}
        options={{ presentation: 'modal', animation: 'slide_from_bottom' }} 
      />
      <InvStack.Screen name="MyProductRequests" component={MyProductRequestsScreen} />
    </InvStack.Navigator>
  );
}

function ProfileStack() {
  const store = useSelector((state) => state.auth.store);
  return (
    <ProfStack.Navigator screenOptions={{ headerShown: false }}>
      <ProfStack.Screen name="Profile" component={ProfileScreen} />
      {store && <ProfStack.Screen name="BusinessProfile" component={BusinessProfileScreen} />}
      <ProfStack.Screen name="Notifications" component={NotificationsScreen} />
    </ProfStack.Navigator>
  );
}

export default function SellerTabs() {
  const { store, serviceProvider } = useSelector((state) => state.auth);
  const { width } = useWindowDimensions();
  const rail = Platform.OS === 'web' && width >= 960;
  const tabOptions = {
    headerShown: false,
    tabBarPosition: rail ? 'left' : 'bottom',
    tabBarVariant: rail ? 'material' : 'uikit',
    tabBarStyle: rail
      ? { width: 208, backgroundColor: COLORS.surface, paddingTop: 24, borderRightColor: COLORS.border, borderRightWidth: 1 }
      : { backgroundColor: COLORS.surface, borderTopColor: COLORS.border, height: 60 },
    tabBarActiveTintColor: COLORS.brandDark,
    tabBarInactiveTintColor: COLORS.textSecondary,
    tabBarLabelStyle: { fontSize: rail ? 14 : 11, fontWeight: '600' },
  };

  // Service provider (no store) gets a simpler tab layout
  if (!store && serviceProvider) {
    return (
      <Tab.Navigator screenOptions={tabOptions}>
        <Tab.Screen
          name="DashTab"
          component={ServiceProviderDashboardScreen}
          options={{
            tabBarLabel: 'Service Jobs',
            tabBarIcon: ({ focused, color }) => (
              <AnimatedTabIcon focused={focused} color={color} IconComponent={LayoutDashboard} />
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

  const isSelfFulfilled = store?.fulfillment_mode === 'self_fulfilled';

  return (
    <Tab.Navigator screenOptions={tabOptions}>
      <Tab.Screen
        name="DashTab"
        component={DashboardStack}
        options={{
          tabBarLabel: 'Dashboard',
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon focused={focused} color={color} IconComponent={LayoutDashboard} />
          )
        }}
      />
      <Tab.Screen
        name="OrdersTab"
        component={OrdersStack}
        options={{
          tabBarLabel: 'Orders',
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon focused={focused} color={color} IconComponent={ClipboardList} />
          )
        }}
      />
      {isSelfFulfilled && (
        <Tab.Screen
          name="InventoryTab"
          component={InventoryStack}
          options={{
            tabBarLabel: 'Inventory',
            tabBarIcon: ({ focused, color }) => (
              <AnimatedTabIcon focused={focused} color={color} IconComponent={Boxes} />
            )
          }}
        />
      )}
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
