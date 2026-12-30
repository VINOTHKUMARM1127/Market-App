import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { useLanguage } from '../../lib/language';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { showAlert } from '../../lib/alert';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import DesktopFooter from '../../components/DesktopFooter';
import { useSelector, useDispatch } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import {
  CheckCircle,
  Clock,
  Edit3,
  MapPin,
  Bell,
  MessageSquare,
  Globe,
  Heart,
  ShoppingBag,
  ChevronRight,
  LogOut,
  User,
  Phone,
  Mail,
  Shield,
  Star,
} from 'lucide-react-native';
import supabase from '../../lib/supabase';
import { fetchProfile } from '../../store/slices/authSlice';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { selectWishlistIds } from '../../store/slices/wishlistSlice';
import RequireLogin from '../../components/RequireLogin';
import { COLORS, SPACING, RADIUS, FONTS, SHADOWS } from '../../constants/theme';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  FadeIn,
  FadeInDown,
  SlideInRight,
} from 'react-native-reanimated';



export default function ProfileScreen({ navigation }) {
  const { t } = useLanguage();
  const dispatch = useDispatch();
  const { isDesktop, showFooter } = useResponsiveLayout();
  const { profile, user, error: profileError } = useSelector((state) => state.auth);
  const activeColor = useSelector(selectActiveColor);
  const wishlistIds = useSelector(selectWishlistIds);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile?.name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);

  // Refresh profile data when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      if (profile?.id) {
        dispatch(fetchProfile(profile.id));
      }
    }, [dispatch, profile?.id])
  );

  async function handleSave() {
    if (!name.trim()) {
      showAlert(translate("Required"), translate("Please enter your name."));
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase
        .from('users')
        .update({ name: name.trim(), phone: phone.trim() })
        .eq('id', profile.id);
      if (error) throw error;
      dispatch(fetchProfile(profile.id));
      setEditing(false);
    } catch (err) {
      showAlert(translate("Error"), err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    showAlert(
      translate("Log Out"),
      translate("Are you sure you want to log out?"),
      [
        { text: translate("Cancel"), style: 'cancel' },
        {
          text: translate("Log Out"),
          style: 'destructive',
          onPress: async () => {
            // SIGNED_OUT clears Redux when the SDK removes the local session.
            const { error } = await supabase.auth.signOut().catch(() => ({ error: true }));
            if (error) showAlert(translate("Log Out"), translate("Could not confirm sign-out on all devices."));
          },
        },
      ]
    );
  }

  const initials = (profile?.name || 'U')
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase())
    .slice(0, 2)
    .join('');

  const isVerified = profile?.verification_status === 'verified';

  return (
    <RequireLogin>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.scroll, isDesktop && styles.scrollDesktop]}
        showsVerticalScrollIndicator={false}
      >
      {isDesktop && <Text style={styles.deskTitle}>{translate("My account")}</Text>}
      <View style={isDesktop ? styles.deskRow : undefined}>
      <View style={isDesktop ? styles.deskLeft : undefined}>
      {/* ──── Profile Header Card ──── */}
      <Animated.View
        entering={FadeIn.duration(400)}
        style={[styles.headerCard, { borderColor: activeColor + '18' }]}
      >
        {/* Background accent */}
        <View style={[styles.headerAccent, { backgroundColor: activeColor }]} />

        <View style={styles.headerContent}>
          {/* Avatar */}
          <View style={[styles.avatarOuter, { borderColor: activeColor + '30' }]}>
            <View style={[styles.avatar, { backgroundColor: activeColor + '15' }]}>
              <Text style={[styles.avatarText, { color: activeColor }]}>
                {initials}
              </Text>
            </View>
          </View>

          {/* Name and email */}
          <View style={styles.headerInfo}>
            <Text style={styles.name} numberOfLines={1}>
              {profile?.name || translate("User")}
            </Text>
            <View style={styles.emailRow}>
              <Mail size={13} color={COLORS.textMuted} />
              <Text style={styles.email} numberOfLines={1}>
                {user?.email || '—'}
              </Text>
            </View>
            {profile?.phone ? (
              <View style={styles.phoneRow}>
                <Phone size={13} color={COLORS.textMuted} />
                <Text style={styles.phone} numberOfLines={1}>
                  {profile.phone}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Verification badge */}
        <View style={styles.badgeRow}>
          <View
            style={[
              styles.verificationBadge,
              {
                backgroundColor: isVerified
                  ? COLORS.success + '14'
                  : COLORS.warning + '14',
                borderColor: isVerified
                  ? COLORS.success + '30'
                  : COLORS.warning + '30',
              },
            ]}
          >
            {isVerified ? (
              <CheckCircle size={14} color={COLORS.success} />
            ) : (
              <Clock size={14} color={COLORS.warning} />
            )}
            <Text
              style={[
                styles.verificationText,
                { color: isVerified ? COLORS.success : COLORS.warning },
              ]}
            >
              {isVerified ? translate("Verified Account") : translate("Not Verified")}
            </Text>
          </View>

          {/* Edit button */}
          <TouchableOpacity
            style={[styles.editBadge, { backgroundColor: activeColor + '12', borderColor: activeColor + '28' }]}
            onPress={() => {
              setName(profile?.name || '');
              setPhone(profile?.phone || '');
              setEditing(true);
            }}
            activeOpacity={0.7}
          >
            <Edit3 size={14} color={activeColor} />
            <Text style={[styles.editBadgeText, { color: activeColor }]}>{t('Edit')}</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>

      {profileError && (
        <TouchableOpacity accessibilityRole="button" onPress={() => dispatch(fetchProfile(profile.id))}>
          <Text accessibilityRole="alert" style={{ color: COLORS.danger, marginBottom: SPACING.lg }}>{profileError} {translate("Tap to retry.")}</Text>
        </TouchableOpacity>
      )}
      {/* ──── Edit Profile Modal ──── */}
      {editing && (
        <Animated.View
          entering={FadeInDown.duration(300).springify()}
          style={styles.editCard}
        >
          <Text style={styles.editTitle}>{t('Edit Profile')}</Text>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>{translate("Full Name")}</Text>
            <View style={[styles.inputWrapper, { borderColor: activeColor + '40' }]}>
              <User size={18} color={COLORS.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder={translate("Enter your name")}
                placeholderTextColor={COLORS.textMuted}
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>{translate("Phone Number")}</Text>
            <View style={[styles.inputWrapper, { borderColor: activeColor + '40' }]}>
              <Phone size={18} color={COLORS.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                placeholder={translate("Enter your phone number")}
                placeholderTextColor={COLORS.textMuted}
                keyboardType="phone-pad"
              />
            </View>
          </View>

          <View style={styles.editActions}>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setEditing(false)}
              activeOpacity={0.7}
            >
              <Text style={styles.cancelText}>{t('Cancel')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: activeColor }]}
              onPress={handleSave}
              disabled={saving}
              activeOpacity={0.8}
            >
              {saving ? (
                <ActivityIndicator color={COLORS.white} size="small" />
              ) : (
                <Text style={styles.saveText}>{t('Save Changes')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      </View>
      <View style={isDesktop ? styles.deskRight : undefined}>
      {/* ──── Quick Actions ──── */}
      <Animated.View entering={FadeInDown.delay(100).duration(400)}>
        <Text style={styles.sectionTitle}>{t('My Activity')}</Text>
        <View style={styles.quickActionsRow}>
          <TouchableOpacity
            style={styles.quickAction}
            onPress={() => navigation.navigate('OrdersTab', { screen: 'Orders' })}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#E8F5E9' }]}>
              <ShoppingBag size={22} color={activeColor} />
            </View>
            <Text style={styles.quickActionLabel}>{t('Orders')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickAction}
            onPress={() => navigation.navigate('HomeTab', { screen: 'Wishlist' })}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#FCE4EC' }]}>
              <Heart size={22} color="#E91E63" />
            </View>
            <Text style={styles.quickActionLabel}>{t('Wishlist')}</Text>
            {wishlistIds.length > 0 && (
              <View style={[styles.quickActionBadge, { backgroundColor: activeColor }]}>
                <Text style={styles.quickActionBadgeText}>{wishlistIds.length}</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickAction}
            onPress={() => navigation.navigate('Addresses')}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#E3F2FD' }]}>
              <MapPin size={22} color="#1976D2" />
            </View>
            <Text style={styles.quickActionLabel}>{t('Addresses')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickAction}
            onPress={() => navigation.navigate('MyReviews')}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#FFF3E0' }]}>
              <Star size={22} color="#F57C00" />
            </View>
            <Text style={styles.quickActionLabel}>{t('Reviews')}</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>

      {/* ──── Menu Section ──── */}
      <Animated.View entering={FadeInDown.delay(200).duration(400)}>
        <Text style={styles.sectionTitle}>{t('Settings')}</Text>
        <View style={styles.menuCard}>
          <MenuItem
            icon={<Bell size={20} color={activeColor} />}
            label={t('Notifications')}
            onPress={() => navigation.navigate('OrdersTab', { screen: 'Notifications' })}
          />
          <View style={styles.menuDivider} />
          <MenuItem
            icon={<MessageSquare size={20} color={activeColor} />}
            label={t('Help & Support')}
            onPress={() => navigation.navigate('Support')}
          />
          <View style={styles.menuDivider} />
          <MenuItem
            icon={<Globe size={20} color={activeColor} />}
            label={t('Language')}
            onPress={() => navigation.navigate('Language')}
          />
          <View style={styles.menuDivider} />
          <MenuItem
            icon={<Shield size={20} color={activeColor} />}
            label={t('Privacy & Security')}
            subtitle={t('Manage your data preferences')}
            onPress={() => navigation.navigate('PrivacySecurity')}
          />
        </View>
      </Animated.View>

      {/* ──── Logout ──── */}
      <Animated.View entering={FadeInDown.delay(300).duration(400)}>
        <TouchableOpacity
          style={styles.logoutBtn}
          onPress={handleLogout}
          activeOpacity={0.7}
        >
          <LogOut size={20} color={COLORS.danger} />
          <Text style={styles.logoutText}>{t('Log Out')}</Text>
        </TouchableOpacity>
      </Animated.View>

      </View>
      </View>

      {/* App version */}
      <Text style={styles.versionText}>Door2Life v1.0.0</Text>

      {/* Bottom safe spacing */}
      <View style={{ height: 32 }} />
      {showFooter && <View style={{ marginHorizontal: -48 }}><DesktopFooter /></View>}
    </ScrollView>
    </RequireLogin>
  );
}

export function ProfileSkeleton() {
  useCustomerLanguage();
  const { isDesktop } = useResponsiveLayout();
  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.scroll, isDesktop && styles.scrollDesktop]}>
      {isDesktop && <Text style={styles.deskTitle}>{translate("My account")}</Text>}
      <View style={isDesktop ? styles.deskRow : undefined}>
        <SkeletonRegion label={translate("Loading customer profile")} style={isDesktop ? styles.deskLeft : undefined}>
          <View style={[styles.headerCard, { borderColor: COLORS.borderLight }]}>
            <SkeletonBlock style={styles.headerAccent} radius={0} />
            <View style={styles.headerContent}>
              <View style={[styles.avatarOuter, { borderColor: COLORS.borderLight }]}>
                <SkeletonBlock style={styles.avatar} />
              </View>
              <View style={styles.headerInfo}>
                <SkeletonLine width="66%" height={16} lineHeight={30} />
                <SkeletonLine width="79%" lineHeight={18} />
              </View>
            </View>
            <View style={styles.badgeRow}>
              <SkeletonBlock width={135} height={30} radius={RADIUS.full} />
              <SkeletonBlock width={61} height={30} radius={RADIUS.full} />
            </View>
          </View>
        </SkeletonRegion>
        <SkeletonRegion label={translate("Loading account options")} style={isDesktop ? styles.deskRight : undefined}>
          <SkeletonRows count={3} renderRow={() => (
            <View style={styles.menuItem}>
              <SkeletonBlock style={styles.menuItemIconBox} />
              <View style={styles.menuItemContent}>
                <SkeletonLine width="65%" />
                <SkeletonLine width="46%" height={8} lineHeight={16} />
              </View>
              <SkeletonBlock width={14} height={14} />
            </View>
          )} />
        </SkeletonRegion>
      </View>
    </ScrollView>
  );
}

/* ─── Reusable MenuItem Component ─── */
function MenuItem({ icon, label, subtitle, onPress }) {
  return (
    <TouchableOpacity
      style={styles.menuItem}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      activeOpacity={0.6}
      disabled={!onPress}
    >
      <View style={styles.menuItemIconBox}>{icon}</View>
      <View style={styles.menuItemContent}>
        <Text style={styles.menuItemLabel}>{label}</Text>
        {subtitle ? (
          <Text style={styles.menuItemSubtitle}>{subtitle}</Text>
        ) : null}
      </View>
      <ChevronRight size={18} color={COLORS.textMuted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scroll: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 12,
  },
  scrollDesktop: { paddingHorizontal: 48, paddingTop: 32, width: '100%', maxWidth: 1440, alignSelf: 'center' },
  deskTitle: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 34, lineHeight: 42, letterSpacing: -0.6, marginBottom: 24 },
  deskRow: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  deskLeft: { width: 380, flexShrink: 0 },
  deskRight: { flex: 1 },

  /* ── Header Card ── */
  headerCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg + 4,
    overflow: 'hidden',
    marginBottom: SPACING.xl,
    borderWidth: 1,
    ...SHADOWS.interactive,
  },
  headerAccent: {
    height: 56,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    opacity: 0.9,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    marginTop: -28,
  },
  avatarOuter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
  },
  avatar: {
    width: 62,
    height: 62,
    borderRadius: 31,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 26,
    fontFamily: 'PlusJakartaSans_700Bold',
  },
  headerInfo: {
    flex: 1,
    marginLeft: SPACING.md,
    paddingTop: 28,
  },
  name: {
    ...FONTS.h2,
    marginBottom: 2,
  },
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  email: {
    ...FONTS.caption,
    flex: 1,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  phone: {
    ...FONTS.caption,
    flex: 1,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.lg,
    paddingTop: SPACING.md,
    gap: SPACING.sm,
  },
  verificationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  verificationText: {
    ...FONTS.small,
    fontWeight: '700',
  },
  editBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  editBadgeText: {
    ...FONTS.small,
    fontWeight: '600',
  },

  /* ── Edit Card ── */
  editCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    marginBottom: SPACING.xl,
    ...SHADOWS.interactive,
  },
  editTitle: {
    ...FONTS.h3,
    marginBottom: SPACING.lg,
  },
  inputGroup: {
    marginBottom: SPACING.lg,
  },
  inputLabel: {
    ...FONTS.small,
    color: COLORS.textSecondary,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    paddingHorizontal: SPACING.md,
  },
  inputIcon: {
    marginRight: SPACING.sm,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    ...FONTS.regular,
    color: COLORS.textPrimary,
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.md,
    marginTop: SPACING.sm,
  },
  cancelBtn: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bg,
  },
  cancelText: {
    ...FONTS.medium,
    color: COLORS.textMuted,
  },
  saveBtn: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
    minWidth: 120,
    alignItems: 'center',
  },
  saveText: {
    ...FONTS.semibold,
    color: COLORS.white,
  },

  /* ── Section Titles ── */
  sectionTitle: {
    ...FONTS.small,
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: SPACING.md,
    marginLeft: 4,
  },

  /* ── Quick Actions ── */
  quickActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.xl,
  },
  quickAction: {
    alignItems: 'center',
    flex: 1,
    position: 'relative',
  },
  quickActionIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  quickActionLabel: {
    ...FONTS.caption,
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  quickActionBadge: {
    position: 'absolute',
    top: -4,
    right: '20%',
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  quickActionBadgeText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: '800',
  },

  /* ── Menu Card ── */
  menuCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    marginBottom: SPACING.xl,
    overflow: 'hidden',
    ...SHADOWS.interactive,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    paddingHorizontal: SPACING.lg,
  },
  menuItemIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.md,
  },
  menuItemContent: {
    flex: 1,
  },
  menuItemLabel: {
    ...FONTS.medium,
  },
  menuItemSubtitle: {
    ...FONTS.caption,
    fontSize: 11,
    marginTop: 1,
  },
  menuDivider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
    marginLeft: 64,
  },

  /* ── Logout ── */
  logoutBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: 15,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.danger + '08',
    borderWidth: 1,
    borderColor: COLORS.danger + '20',
  },
  logoutText: {
    ...FONTS.semibold,
    color: COLORS.danger,
    fontSize: 15,
  },

  /* ── Version ── */
  versionText: {
    ...FONTS.caption,
    textAlign: 'center',
    marginTop: SPACING.xl,
    color: COLORS.textMuted + '80',
    fontSize: 11,
  },
});
