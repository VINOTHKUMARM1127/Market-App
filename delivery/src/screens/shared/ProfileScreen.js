import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, Alert, ActivityIndicator } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { clearAuth } from '../../store/slices/authSlice';
import { clearDeliveryState } from '../../store/slices/deliverySlice';
import { ChevronRight } from '../../constants/icons';
import AnimatedPressable from '../../components/AnimatedPressable';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
// Removed expo-notifications as it causes crashes in Expo Go >= SDK 53

export default function ProfileScreen({ navigation }) {
  const dispatch = useDispatch();
  const { profile, store, deliveryPartner } = useSelector((state) => state.auth);
  
  const [pushEnabled, setPushEnabled] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    checkPushStatus();
  }, []);

  async function checkPushStatus() {
    if (!profile?.id) return;
    try {
      const { data } = await supabase
        .from('push_tokens')
        .select('token')
        .eq('user_id', profile.id)
        .limit(1);
      
      setPushEnabled(data && data.length > 0);
    } catch (err) {
      console.warn('Error checking push status:', err);
    }
  }

  async function togglePush() {
    setLoading(true);
    try {
      if (!pushEnabled) {
        Alert.alert('Notice', 'Push notifications require a custom development build. This feature is simulated in Expo Go.');
        
        await supabase.from('push_tokens').upsert({
          user_id: profile.id,
          token: 'simulated_token_for_expo_go',
          platform: 'expo'
        });
        setPushEnabled(true);
      } else {
        await supabase
          .from('push_tokens')
          .delete()
          .eq('user_id', profile.id);
        setPushEnabled(false);
      }
    } catch (err) {
      Alert.alert('Error', err.message);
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
            await supabase.auth.signOut();
            dispatch(clearAuth());
            dispatch(clearDeliveryState());
          }
        }
      ]
    );
  }

  return (
    <View style={styles.container}>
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
            <Text style={styles.roleText}>{(profile.role || '').replace(/_/g, ' ').toUpperCase()}</Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Account Settings</Text>
        
        {profile.role === 'store_owner' && store && (
          <TouchableOpacity 
            style={styles.menuItem}
            onPress={() => navigation.navigate('BusinessProfile')}
            activeOpacity={0.7}
          >
            <Text style={styles.menuText}>Business Profile</Text>
            <ChevronRight color={COLORS.textSecondary} size={20} />
          </TouchableOpacity>
        )}

        <View style={styles.menuItem}>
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
        </View>

        <TouchableOpacity 
          style={styles.menuItem}
          onPress={() => Alert.alert('Support', 'Contact admin at support@doorly.app')}
          activeOpacity={0.7}
        >
          <Text style={styles.menuText}>Help & Support</Text>
          <ChevronRight color={COLORS.textSecondary} size={20} />
        </TouchableOpacity>
      </View>

      <AnimatedPressable style={styles.logoutButton} onPress={handleLogout}>
        <Text style={styles.logoutText}>Sign Out</Text>
      </AnimatedPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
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
