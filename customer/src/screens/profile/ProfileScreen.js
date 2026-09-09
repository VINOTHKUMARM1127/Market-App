import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { CheckCircle, Clock, Edit3, MapPin, Bell, MessageSquare, Globe } from 'lucide-react-native';
import supabase from '../../lib/supabase';
import { clearAuth, fetchProfile } from '../../store/slices/authSlice';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function ProfileScreen({ navigation }) {
  const dispatch = useDispatch();
  const { profile, user } = useSelector((state) => state.auth);
  const activeColor = useSelector(selectActiveColor);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile?.name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      const { error } = await supabase.from('users')
        .update({ name: name.trim(), phone: phone.trim() })
        .eq('id', profile.id);
      if (error) throw error;
      dispatch(fetchProfile(profile.id));
      setEditing(false);
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    dispatch(clearAuth());
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      {/* Avatar */}
      <View style={styles.avatarSection}>
        <View style={[styles.avatar, { backgroundColor: activeColor + '20' }]}>
          <Text style={[styles.avatarText, { color: activeColor }]}>
            {(profile?.name || 'U').charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text style={styles.name}>{profile?.name || 'User'}</Text>
        <Text style={styles.email}>{user?.email}</Text>

        {/* Verification badge — read-only */}
        <View style={[styles.verificationBadge, { backgroundColor: profile?.verification_status === 'verified' ? COLORS.success + '20' : COLORS.warning + '20' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {profile?.verification_status === 'verified' ? (
              <CheckCircle size={14} color={COLORS.success} style={{ marginRight: 4 }} />
            ) : (
              <Clock size={14} color={COLORS.warning} style={{ marginRight: 4 }} />
            )}
            <Text style={[styles.verificationText, { color: profile?.verification_status === 'verified' ? COLORS.success : COLORS.warning }]}>
              {profile?.verification_status === 'verified' ? 'Verified' : 'Not Verified'}
            </Text>
          </View>
        </View>
      </View>

      {/* Edit profile */}
      {editing ? (
        <View style={styles.editSection}>
          <Text style={styles.label}>Name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholderTextColor={COLORS.textMuted} />
          <Text style={styles.label}>Phone</Text>
          <TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholderTextColor={COLORS.textMuted} />
          <View style={styles.editActions}>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditing(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.saveBtn, { backgroundColor: activeColor }]} onPress={handleSave} disabled={saving}>
              {saving ? <ActivityIndicator color={COLORS.white} size="small" /> : <Text style={styles.saveText}>Save</Text>}
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <TouchableOpacity style={styles.menuItem} onPress={() => setEditing(true)}>
          <Edit3 size={20} color={COLORS.textSecondary} style={styles.menuIcon} />
          <Text style={styles.menuText}>Edit Profile</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
      )}

      {/* Menu items */}
      <View style={styles.menu}>
        <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('Addresses')}>
          <MapPin size={20} color={COLORS.textSecondary} style={styles.menuIcon} />
          <Text style={styles.menuText}>My Addresses</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('OrdersTab', { screen: 'Notifications' })}>
          <Bell size={20} color={COLORS.textSecondary} style={styles.menuIcon} />
          <Text style={styles.menuText}>Notifications</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('Support')}>
          <MessageSquare size={20} color={COLORS.textSecondary} style={styles.menuIcon} />
          <Text style={styles.menuText}>Support</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('Language')}>
          <Globe size={20} color={COLORS.textSecondary} style={styles.menuIcon} />
          <Text style={styles.menuText}>Language</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
      </View>

      {/* Logout */}
      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Text style={styles.logoutText}>Log Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xl, paddingTop: 20 },
  avatarSection: { alignItems: 'center', marginBottom: SPACING.xxl },
  avatar: { width: 80, height: 80, borderRadius: 40, justifyContent: 'center', alignItems: 'center', marginBottom: SPACING.md },
  avatarText: { fontSize: 32, fontWeight: '700' },
  name: { ...FONTS.h2 },
  email: { ...FONTS.caption, marginTop: 4 },
  verificationBadge: { marginTop: SPACING.md, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.xs, borderRadius: RADIUS.full },
  verificationText: { ...FONTS.small, fontWeight: '700' },
  editSection: { backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.lg, padding: SPACING.xl, marginBottom: SPACING.xl },
  label: { ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary, marginBottom: SPACING.xs, marginTop: SPACING.md },
  input: { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, paddingHorizontal: SPACING.lg, paddingVertical: 12, color: COLORS.textPrimary, borderWidth: 1, borderColor: COLORS.border },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.md, marginTop: SPACING.xl },
  cancelBtn: { paddingHorizontal: SPACING.xl, paddingVertical: 10 },
  cancelText: { ...FONTS.medium, color: COLORS.textMuted },
  saveBtn: { paddingHorizontal: SPACING.xl, paddingVertical: 10, borderRadius: RADIUS.md },
  saveText: { ...FONTS.semibold, color: COLORS.white },
  menu: { gap: 1, marginBottom: SPACING.xxl },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: SPACING.lg, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  menuIcon: { marginRight: SPACING.md },
  menuText: { ...FONTS.medium, flex: 1 },
  menuArrow: { ...FONTS.h2, color: COLORS.textMuted },
  logoutBtn: { paddingVertical: 14, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.danger, alignItems: 'center', marginTop: SPACING.md },
  logoutText: { ...FONTS.semibold, color: COLORS.danger },
});
