import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, ActivityIndicator, Platform, ScrollView } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { Alert } from '../../lib/alert';
import { ChevronRight } from '../../constants/icons';
import AnimatedPressable from '../../components/AnimatedPressable';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
// Removed expo-notifications as it causes crashes in Expo Go >= SDK 53

export default function ProfileScreen({ navigation }) {
  const isWeb = Platform.OS === 'web';
  const { profile, store, serviceProvider } = useSelector((state) => state.auth);
  
  const [pushEnabled, setPushEnabled] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isWeb) checkPushStatus();
  }, [profile?.id, isWeb]);

  async function checkPushStatus() {
    if (!profile?.id) return;
    try {
      const { loadPushSubscription } = await import('../../lib/pushNotifications');
      setPushEnabled(Boolean(await loadPushSubscription(profile.id)));
    } catch {
      setPushEnabled(false);
    }
  }

  async function togglePush() {
    if (!profile?.id || loading) return;
    setLoading(true);
    try {
      const { registerForPushNotificationsAsync, disablePushSubscription } = await import('../../lib/pushNotifications');
      if (pushEnabled) {
        await disablePushSubscription(profile.id);
        setPushEnabled(false);
      } else {
        const token = await registerForPushNotificationsAsync(profile.id);
        if (!token) {
          Alert.alert('Notifications Unavailable', 'Enable notification permission on a supported device build.');
          return;
        }
        setPushEnabled(true);
      }
    } catch (err) {
      Alert.alert('Notification Settings Could Not Save', err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Sign Out', 
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase.auth.signOut();
            if (error) Alert.alert('Unable to sign out', error.message);
          }
        }
      ]
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>Profile</Text>
      </View>

      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{profile.name ? profile.name[0].toUpperCase() : 'U'}</Text>
        </View>
        <View style={styles.profileInfo}>
          <Text style={styles.name}>{profile.name || 'User'}</Text>
          <Text style={styles.email}>{profile.email}</Text>
          <View style={styles.roleBadge}>
            <Text style={styles.roleText}>{store ? 'STORE OWNER' : serviceProvider ? 'SERVICE PROVIDER' : 'PROVIDER'}</Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Account Settings</Text>
        
        {store && (
          <TouchableOpacity 
            style={styles.menuItem}
            onPress={() => navigation.navigate('BusinessProfile')}
            activeOpacity={0.7}
          >
            <Text style={styles.menuText}>Business Profile</Text>
            <ChevronRight color={COLORS.textSecondary} size={20} />
          </TouchableOpacity>
        )}

        <TouchableOpacity accessibilityRole="button" style={styles.menuItem} onPress={() => navigation.navigate('Notifications')}>
          <Text style={styles.menuText}>Notifications</Text>
          <ChevronRight color={COLORS.textSecondary} size={20} />
        </TouchableOpacity>

        {!isWeb && <View style={styles.menuItem}>
          <Text style={styles.menuText}>Push Notifications</Text>
          {loading ? (
            <ActivityIndicator color={COLORS.brand} size="small" />
          ) : (
            <Switch
              value={pushEnabled}
              onValueChange={togglePush}
              trackColor={{ false: COLORS.border, true: COLORS.brand + '80' }}
              thumbColor={pushEnabled ? COLORS.brand : COLORS.textMuted}
            />
          )}
        </View>}

        <TouchableOpacity 
          style={styles.menuItem}
          onPress={() => Alert.alert('Support', 'Contact admin at support@doorly.app')}
          activeOpacity={0.7}
        >
          <Text style={styles.menuText}>Help & Support</Text>
          <ChevronRight color={COLORS.textSecondary} size={20} />
        </TouchableOpacity>
      </View>

      <AnimatedPressable accessibilityRole="button" style={styles.logoutButton} onPress={handleLogout}>
        <Text style={styles.logoutText}>Sign Out</Text>
      </AnimatedPressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { width: '100%', maxWidth: 780, alignSelf: 'center', paddingBottom: SPACING.lg },
  header: { padding: SPACING.lg, paddingBottom: SPACING.md },
  title: { ...FONTS.h1, fontSize: 24 },
  profileCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surfaceLight, margin: SPACING.lg, padding: SPACING.lg, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: COLORS.surface, justifyContent: 'center', alignItems: 'center', marginRight: SPACING.md },
  avatarText: { ...FONTS.bold, fontSize: 24, color: COLORS.brand },
  profileInfo: { flex: 1 },
  name: { ...FONTS.semibold, fontSize: 18, marginBottom: 4 },
  email: { ...FONTS.regular, color: COLORS.textSecondary, marginBottom: 8 },
  roleBadge: { alignSelf: 'flex-start', backgroundColor: COLORS.brand + '20', paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: COLORS.brand },
  roleText: { ...FONTS.bold, fontSize: 10, color: COLORS.brand },
  section: { marginHorizontal: SPACING.lg, marginTop: SPACING.md },
  sectionTitle: { ...FONTS.h3, marginBottom: SPACING.md },
  menuItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: COLORS.surface, padding: SPACING.lg, borderRadius: RADIUS.md, marginBottom: SPACING.sm, borderWidth: 1, borderColor: COLORS.border },
  menuText: { ...FONTS.medium, fontSize: 15 },
  logoutButton: { margin: SPACING.lg, marginTop: 'auto', backgroundColor: COLORS.surfaceLight, paddingVertical: 14, borderRadius: RADIUS.md, alignItems: 'center', borderWidth: 1, borderColor: COLORS.danger + '50' },
  logoutText: { ...FONTS.semibold, color: COLORS.danger, fontSize: 15 },
});
