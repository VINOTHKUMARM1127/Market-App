import React, { useEffect, useState } from 'react';
import 'react-native-gesture-handler'; // Required for React Navigation
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';
import { store } from './src/store';
import AppNavigator from './src/navigation/AppNavigator';
import { supabaseConfigured } from './src/lib/supabase';
import { withTimeout } from './src/lib/fetchWithTimeout';
import * as Font from 'expo-font';
import { 
  PlusJakartaSans_400Regular,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold
} from '@expo-google-fonts/plus-jakarta-sans';
import { View, Text, Platform } from 'react-native';

// AlertProvider only exists in the .web.js file; on native it's a no-op wrapper.
let AlertProvider;
try {
  // On web, the bundler resolves alert.web.js which exports AlertProvider
  const alertModule = require('./src/lib/alert');
  AlertProvider = alertModule.AlertProvider || null;
} catch (e) {
  AlertProvider = null;
}
// Fallback: if no AlertProvider, just pass children through
const AlertWrapper = AlertProvider || (({ children }) => children);

export default function App() {
  const [fontsLoaded, setFontsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadFonts() {
      try {
        await withTimeout(Font.loadAsync({
          PlusJakartaSans_400Regular,
          PlusJakartaSans_600SemiBold,
          PlusJakartaSans_700Bold,
          PlusJakartaSans_800ExtraBold,
        }), 10000);
      } catch {
        console.warn('Could not load the app fonts.');
      } finally {
        if (active) setFontsLoaded(true);
      }
    }
    loadFonts();
    return () => { active = false; };
  }, []);

  if (!supabaseConfigured) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Text accessibilityRole="alert">Connection unavailable. Check the Supabase settings for this build.</Text>
      </View>
    );
  }

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: '#f7faf8' }} />
    );
  }

  return (
    <View style={styles.appContainer}>
      <View style={styles.appContent}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <Provider store={store}>
            <SafeAreaProvider>
              <AlertWrapper>
                <StatusBar style="dark" />
                <AppNavigator />
              </AlertWrapper>
            </SafeAreaProvider>
          </Provider>
        </GestureHandlerRootView>
      </View>
    </View>
  );
}

const styles = {
  appContainer: {
    flex: 1,
    backgroundColor: Platform.OS === 'web' ? '#eef2f0' : '#ffffff',
    alignItems: 'center', // Keep center alignment for background
  },
  appContent: {
    flex: 1,
    width: '100%',
    maxWidth: '100%', // Removed 500px constraint, AppNavigator handles this now
    backgroundColor: '#ffffff',
    ...(Platform.OS === 'web' ? {
      boxShadow: '0px 0px 20px rgba(0,0,0,0.05)',
      overflow: 'hidden', // prevent scrolling outside
    } : {}),
  }
};
