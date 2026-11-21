import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import supabase from './supabase';

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

if (Platform.OS !== 'web' && !isExpoGo) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

const subscriptionKey = (userId) => `market-push-token:${userId}`;

export function loadPushSubscription(userId) {
  return AsyncStorage.getItem(subscriptionKey(userId));
}

export async function disablePushSubscription(userId) {
  const token = await loadPushSubscription(userId);
  if (!token) return;
  const { error } = await supabase.from('push_tokens').delete().eq('user_id', userId).eq('token', token);
  if (error) throw error;
  await AsyncStorage.removeItem(subscriptionKey(userId));
}

export async function registerForPushNotificationsAsync(userId) {
  if (Platform.OS === 'web') return null;
  if (isExpoGo) {
    console.log('Push notifications are unavailable in Expo Go. Use a dev build to test them.');
    return null;
  }

  let token;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }

  if (Device.isDevice) {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      console.log('Failed to get push token for push notification!');
      return null;
    }
    token = await Notifications.getExpoPushTokenAsync({
      projectId: Constants.expoConfig?.extra?.eas?.projectId,
    });
  } else {
    console.log('Must use physical device for Push Notifications');
    return null;
  }

  if (token && userId) {
    // Save to Supabase
    const { error } = await supabase
      .from('push_tokens')
      .upsert(
        {
          user_id: userId,
          token: token.data,
          platform: Platform.OS,
          device_id: Constants.sessionId, // Or use another device identifier if needed
        },
        { onConflict: 'user_id, token' }
      );
      
    if (error) throw error;
    await AsyncStorage.setItem(subscriptionKey(userId), token.data);
  }

  return token?.data;
}

export function setupNotificationListeners(navigationRef) {
  if (Platform.OS === 'web' || isExpoGo) {
    console.log('Notification listeners unavailable in Expo Go. Use a dev build to test them.');
    return () => {};
  }

  const notificationListener = Notifications.addNotificationReceivedListener(notification => {
    console.log('Notification received in foreground:', notification);
  });

  const responseListener = Notifications.addNotificationResponseReceivedListener(response => {
    console.log('Notification clicked:', response);

    const data = response.notification?.request?.content?.data;
    if (!data || !navigationRef?.current) return;

    const notificationType = data.type;

    // Notification payload shape (from notify_user + send-push-notification edge function):
    //   data: { type: 'delivery_assigned', order_id: '...', notificationId: '...' }
    //   data: { type: 'new_order_available', order_id: '...', notificationId: '...' }
    //   data: { type: 'general', ... }

    try {
      if (notificationType === 'delivery_assigned') {
        // A new order was assigned — navigate to active delivery screen
        navigationRef.current.navigate('DashTab', { screen: 'ActiveDelivery' });
      } else if (notificationType === 'new_order_available') {
        // A new order is available in the pool — navigate to available orders
        navigationRef.current.navigate('OrdersTab', { screen: 'AvailableOrders' });
      }
      // For other notification types (general, etc.), just open the app (no specific navigation)
    } catch (err) {
      console.warn('Notification deep link navigation failed:', err);
    }
  });

  return () => {
    notificationListener.remove();
    responseListener.remove();
  };
}

