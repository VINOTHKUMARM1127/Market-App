import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { COLORS, FONTS, SPACING, RADIUS } from '../../constants/theme';
import { AlertCircle } from 'lucide-react-native';
import { useSelector } from 'react-redux';

export default function NotFoundScreen() {
  useCustomerLanguage();
  const navigation = useNavigation();
  const { session } = useSelector((state) => state.auth);

  React.useEffect(() => {
    if (Platform.OS === 'web' && !session) {
      // If signed out and they hit an unknown URL (which on AuthStack includes all protected routes),
      // save the URL and redirect to Login
      if (window.location.pathname !== '/' && window.location.pathname !== '/login') {
        sessionStorage.setItem('door2life_redirect', window.location.pathname);
      }
      navigation.replace('Login');
    }
  }, [session, navigation]);

  if (!session && Platform.OS === 'web') {
    return null; // Don't flash the 404 screen while redirecting
  }

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <AlertCircle size={48} color={COLORS.textMuted} style={styles.icon} />
        <Text style={styles.title}>{translate("Page Not Found")}</Text>
        <Text style={styles.subtitle}>{translate("The page you're looking for doesn't exist or you don't have access.")}</Text>
        
        <TouchableOpacity 
          style={styles.button}
          onPress={() => {
            if (navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('HomeTab', { screen: 'Home' });
            }
          }}
        >
          <Text style={styles.buttonText}>{translate("Back to Home")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.xxxl,
    borderRadius: RADIUS.xl,
    alignItems: 'center',
    maxWidth: 400,
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  icon: {
    marginBottom: SPACING.lg,
  },
  title: {
    ...FONTS.h2,
    marginBottom: SPACING.sm,
    textAlign: 'center',
  },
  subtitle: {
    ...FONTS.medium,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: SPACING.xxxl,
    lineHeight: 22,
  },
  button: {
    backgroundColor: COLORS.brand,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: RADIUS.md,
    width: '100%',
    alignItems: 'center',
  },
  buttonText: {
    ...FONTS.bold,
    color: COLORS.white,
  },
});
