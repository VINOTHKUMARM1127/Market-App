import React, { useEffect, useState } from 'react';
import 'react-native-gesture-handler'; // Required for React Navigation
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';
import { store } from './src/store';
import AppNavigator from './src/navigation/AppNavigator';
import * as Font from 'expo-font';
import { 
  PlusJakartaSans_400Regular,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold
} from '@expo-google-fonts/plus-jakarta-sans';
import { View, ActivityIndicator, Platform } from 'react-native';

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
    async function loadFonts() {
      await Font.loadAsync({
        PlusJakartaSans_400Regular,
        PlusJakartaSans_600SemiBold,
        PlusJakartaSans_700Bold,
        PlusJakartaSans_800ExtraBold,
      });
      setFontsLoaded(true);
    }
    loadFonts();
  }, []);

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f7faf8' }}>
        <ActivityIndicator size="large" color="#006e2f" />
      </View>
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
