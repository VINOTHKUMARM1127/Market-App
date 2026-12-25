import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { showAlert } from '../../lib/alert';
import * as Location from 'expo-location';
import { MapPin } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function LocationPermissionScreen({ navigation }) {
  useCustomerLanguage();
  const [loading, setLoading] = useState(false);

  async function requestPermission() {
    setLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        navigation.goBack();
      } else {
        showAlert(
          translate("Permission Denied"),
          translate("You can still add addresses manually. Location helps us find nearby stores."),
          [{ text: translate("OK"), onPress: () => navigation.goBack() }]
        );
      }
    } catch (err) {
      showAlert(translate("Error"), err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <MapPin size={48} color={COLORS.brand} style={styles.icon} />
      <Text style={styles.title}>{translate("Enable Location")}</Text>
      <Text style={styles.subtitle}>{translate("We need your location to find nearby stores and check delivery availability in your area.")} </Text>

      <TouchableOpacity
        style={styles.button}
        onPress={requestPermission}
        disabled={loading}
        activeOpacity={0.7}
      >
        <Text style={styles.buttonText}>{translate("Allow Location Access")}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.skipButton}
        onPress={() => navigation.goBack()}
        activeOpacity={0.7}
      >
        <Text style={styles.skipText}>{translate("Enter address manually instead")}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xxl,
  },
  icon: {
    fontSize: 60,
    marginBottom: 24,
  },
  title: {
    ...FONTS.h1,
    fontSize: 24,
    marginBottom: 8,
  },
  subtitle: {
    ...FONTS.caption,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 32,
  },
  button: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    paddingHorizontal: 32,
    width: '100%',
    alignItems: 'center',
  },
  buttonText: {
    ...FONTS.semibold,
    color: COLORS.white,
    fontSize: 15,
  },
  skipButton: {
    marginTop: SPACING.lg,
    padding: SPACING.md,
  },
  skipText: {
    ...FONTS.caption,
    color: COLORS.brand,
    fontSize: 13,
  },
});
