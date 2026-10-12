import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSelector } from 'react-redux';
import { selectActiveColor } from '../../store/slices/themeSlice';
import LottieView from 'lottie-react-native';
import { CheckCircle } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function ServiceConfirmationScreen({ route, navigation }) {
  const { requestId = '', serviceName = 'Service' } = route.params || {};
  const activeColor = useSelector(selectActiveColor);
  const animation = useRef(null);

  useEffect(() => {
    if (animation.current) {
      animation.current.play();
    }
  }, []);

  return (
    <View style={styles.container}>
      {Platform.OS === 'web' ? (
        <CheckCircle size={100} color={COLORS.success || '#10b981'} style={{ marginBottom: SPACING.xl }} />
      ) : (
        <LottieView
          ref={animation}
          source={require('../../../assets/lottie/success-check.json')}
          autoPlay
          loop={false}
          style={styles.lottie}
        />
      )}
      <Text style={styles.title}>Request Submitted!</Text>
      <Text style={styles.subtitle}>We'll connect you with a {serviceName} provider shortly.</Text>
      <View style={styles.idBox}>
        <Text style={styles.idLabel}>Request ID</Text>
        <Text style={styles.idValue}>{requestId ? requestId.slice(0, 8).toUpperCase() : 'CONFIRMED'}</Text>
      </View>
      <TouchableOpacity
        style={[styles.button, { backgroundColor: activeColor }]}
        onPress={() => navigation.navigate('Home')}
        activeOpacity={0.7}
      >
        <Text style={styles.buttonText}>Back to Home</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg, justifyContent: 'center', alignItems: 'center', padding: SPACING.xxl },
  lottie: { width: 120, height: 120, marginBottom: SPACING.xl },
  title: { ...FONTS.h1, fontSize: 24, marginTop: SPACING.sm },
  subtitle: { ...FONTS.caption, fontSize: 14, textAlign: 'center', marginTop: SPACING.sm, lineHeight: 20 },
  idBox: { marginTop: SPACING.xxl, padding: SPACING.xl, backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.lg, alignItems: 'center', minWidth: 200 },
  idLabel: { ...FONTS.caption },
  idValue: { ...FONTS.bold, fontSize: 18, marginTop: 4, letterSpacing: 2 },
  button: { marginTop: SPACING.xxxl, paddingHorizontal: SPACING.xxxl, paddingVertical: 14, borderRadius: RADIUS.md, width: '100%', alignItems: 'center' },
  buttonText: { ...FONTS.semibold, color: COLORS.white, fontSize: 15 },
});
