import React from 'react';
import {
  View, Text, StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import AnimatedPressable from '../../components/AnimatedPressable';
import { Truck, Store, Bike } from '../../constants/icons';
import { useSelector, useDispatch } from 'react-redux';
import { setTargetRole } from '../../store/slices/authSlice';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function RoleSelectScreen({ navigation }) {
  const session = useSelector((state) => state.auth.session);
  const dispatch = useDispatch();

  function selectRole(role) {
    if (session) {
      dispatch(setTargetRole(role));
    } else {
      navigation.navigate('Login', { role });
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <View style={styles.logoContainer}>
          <Truck color={COLORS.brand} size={60} strokeWidth={2.5} />
        </View>
        <Text style={styles.title}>Maket Provider</Text>
        <Text style={styles.subtitle}>Choose your role to get started</Text>

        <View style={styles.cards}>
          <AnimatedPressable
            style={styles.card}
            onPress={() => selectRole('store_owner')}
            activeScale={0.96}
          >
            <LinearGradient
              colors={[COLORS.surfaceLight, 'transparent']}
              style={StyleSheet.absoluteFill}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              borderRadius={RADIUS.lg}
            />
            <View style={styles.cardIconBox}>
              <Store color={COLORS.brand} size={32} />
            </View>
            <Text style={styles.cardTitle}>Seller / Service Provider</Text>
            <Text style={styles.cardDesc}>
              Sell products, manage inventory, or offer services
            </Text>
          </AnimatedPressable>

          <AnimatedPressable
            style={styles.card}
            onPress={() => selectRole('delivery_partner')}
            activeScale={0.96}
          >
            <LinearGradient
              colors={[COLORS.surfaceLight, 'transparent']}
              style={StyleSheet.absoluteFill}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              borderRadius={RADIUS.lg}
            />
            <View style={styles.cardIconBox}>
              <Bike color={COLORS.info} size={32} />
            </View>
            <Text style={styles.cardTitle}>Delivery Partner</Text>
            <Text style={styles.cardDesc}>
              Pick up and deliver orders in your area
            </Text>
          </AnimatedPressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.xxl,
  },
  logoContainer: { 
    alignSelf: 'center',
    marginBottom: 16,
    padding: 20,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  title: { ...FONTS.h1, fontSize: 28, textAlign: 'center' },
  subtitle: {
    ...FONTS.caption,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 40,
  },
  cards: { gap: SPACING.lg },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xxl,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  cardIconBox: { 
    width: 60,
    height: 60,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardTitle: { ...FONTS.h3, marginBottom: 4 },
  cardDesc: { ...FONTS.caption, fontSize: 13, lineHeight: 18 },
});
