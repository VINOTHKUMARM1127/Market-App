import React from 'react';
import { View, Text, Platform, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider as ReduxProvider } from 'react-redux';
import { store } from './src/store';
import AppNavigator from './src/navigation/AppNavigator';
import { supabaseConfigured } from './src/lib/supabase';
import { AlertProvider } from './src/lib/alert';
import { COLORS } from './src/constants/theme';

// Polyfill for React Native URL (needed for Supabase in some environments)
import 'react-native-url-polyfill/auto';

export default function App() {
  if (!supabaseConfigured) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Text accessibilityRole="alert">Connection unavailable. Check the Supabase settings for this build.</Text>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ReduxProvider store={store}>
        <SafeAreaProvider>
          <AlertProvider>
            <StatusBar style="dark" />
            <View style={styles.shell}><AppNavigator /></View>
          </AlertProvider>
        </SafeAreaProvider>
      </ReduxProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    ...(Platform.OS === 'web' && { width: '100%', alignSelf: 'center', maxWidth: 1400 }),
  },
});
