import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSelector } from 'react-redux';
import { COLORS, SHADOWS } from '../constants/theme';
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
      <DashStack.Screen name="Notifications" component={NotificationsScreen} />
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
  return (
    <ProfStack.Navigator screenOptions={{ headerShown: false }}>
      <ProfStack.Screen name="Profile" component={ProfileScreen} />
      <ProfStack.Screen name="BusinessProfile" component={BusinessProfileScreen} />
    </ProfStack.Navigator>
  );
}

export default function SellerTabs() {
  const { store, serviceProvider } = useSelector((state) => state.auth);

  // Service provider (no store) gets a simpler tab layout
  if (!store && serviceProvider) {
    return (
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            backgroundColor: COLORS.surface,
            borderTopWidth: 0,
            ...SHADOWS.md,
            height: 60,
            paddingBottom: 8,
          },
          tabBarActiveTintColor: COLORS.brand,
          tabBarInactiveTintColor: COLORS.textMuted,
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        }}
      >
        <Tab.Screen
          name="DashTab"
          component={ServiceProviderDashboardScreen}
          options={{
            tabBarLabel: 'Dashboard',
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
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: COLORS.surface,
          borderTopWidth: 0,
          ...SHADOWS.md,
          height: 60,
          paddingBottom: 8,
        },
        tabBarActiveTintColor: COLORS.brand,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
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
