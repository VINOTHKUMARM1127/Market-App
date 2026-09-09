import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { COLORS, SHADOWS } from '../constants/theme';
import { Home, PackageSearch, Wallet, User } from '../constants/icons';
import AnimatedTabIcon from '../components/AnimatedTabIcon';

// Delivery screens
import DeliveryDashboardScreen from '../screens/delivery/DeliveryDashboardScreen';
import AvailableOrdersScreen from '../screens/delivery/AvailableOrdersScreen';
import AcceptOrderScreen from '../screens/delivery/AcceptOrderScreen';
import ActiveDeliveryScreen from '../screens/delivery/ActiveDeliveryScreen';
import OtpConfirmScreen from '../screens/delivery/OtpConfirmScreen';
import EarningsScreen from '../screens/delivery/EarningsScreen';

// Shared screens
import ProfileScreen from '../screens/shared/ProfileScreen';
import NotificationsScreen from '../screens/shared/NotificationsScreen';

const Tab = createBottomTabNavigator();
const DashStack = createNativeStackNavigator();
const OrderStack = createNativeStackNavigator();
const EarnStack = createNativeStackNavigator();
const ProfStack = createNativeStackNavigator();

function DashboardStack() {
  return (
    <DashStack.Navigator screenOptions={{ headerShown: false }}>
      <DashStack.Screen name="DeliveryDashboard" component={DeliveryDashboardScreen} />
      <DashStack.Screen name="ActiveDelivery" component={ActiveDeliveryScreen} />
      <DashStack.Screen name="OtpConfirm" component={OtpConfirmScreen} />
      <DashStack.Screen name="Notifications" component={NotificationsScreen} />
    </DashStack.Navigator>
  );
}

function AvailableOrdersStack() {
  return (
    <OrderStack.Navigator screenOptions={{ headerShown: false }}>
      <OrderStack.Screen name="AvailableOrders" component={AvailableOrdersScreen} />
      <OrderStack.Screen name="AcceptOrder" component={AcceptOrderScreen} />
    </OrderStack.Navigator>
  );
}

function EarningsStack() {
  return (
    <EarnStack.Navigator screenOptions={{ headerShown: false }}>
      <EarnStack.Screen name="Earnings" component={EarningsScreen} />
    </EarnStack.Navigator>
  );
}

function ProfileStack() {
  return (
    <ProfStack.Navigator screenOptions={{ headerShown: false }}>
      <ProfStack.Screen name="Profile" component={ProfileScreen} />
    </ProfStack.Navigator>
  );
}

export default function DeliveryTabs() {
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
          tabBarLabel: 'Home',
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon focused={focused} color={color} IconComponent={Home} />
          )
        }}
      />
      <Tab.Screen
        name="OrdersTab"
        component={AvailableOrdersStack}
        options={{
          tabBarLabel: 'Orders',
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon focused={focused} color={color} IconComponent={PackageSearch} />
          )
        }}
      />
      <Tab.Screen
        name="EarningsTab"
        component={EarningsStack}
        options={{
          tabBarLabel: 'Earnings',
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon focused={focused} color={color} IconComponent={Wallet} />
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
