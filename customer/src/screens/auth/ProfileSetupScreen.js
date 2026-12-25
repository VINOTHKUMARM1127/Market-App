import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView } from 'react-native';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { showAlert } from '../../lib/alert';
import { useDispatch, useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchProfile } from '../../store/slices/authSlice';
import DynamicForm from '../../components/DynamicForm';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

/**
 * Profile setup — reads mandatory fields from form_field_config
 * where form_name = 'customer_registration'. No hardcoded fields.
 */
export default function ProfileSetupScreen({ navigation }) {
  useCustomerLanguage();
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);

  function handleChange(field, value) {
    setValues((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSave() {
    if (!values.name?.trim()) {
      showAlert(translate("Required"), translate("Please enter your name"));
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase
        .from('users')
        .update({
          name: values.name.trim(),
          phone: values.phone?.trim() || null,
        })
        .eq('id', user.id);
      if (error) throw error;
      dispatch(fetchProfile(user.id));
      // AppNavigator will auto-redirect to MainTabs once profile has a name
    } catch (err) {
      showAlert(translate("Error"), err.message);
    } finally {
      setSaving(false);
    }
  }

  const { isDesktop } = useResponsiveLayout();

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.scroll, isDesktop && styles.desktopScroll]}>
      <View style={isDesktop ? styles.desktopFormContainer : undefined}>
      <View style={styles.header}>
        <Text style={styles.title}>{translate("Complete Your Profile")}</Text>
        <Text style={styles.subtitle}>{translate("Tell us a bit about yourself")}</Text>
      </View>

      <DynamicForm
        formName="customer_registration"
        values={values}
        onChange={handleChange}
      />

      <TouchableOpacity
        style={[styles.button, saving && styles.buttonDisabled]}
        onPress={handleSave}
        disabled={saving}
        activeOpacity={0.7}
      >
        {saving ? (
          <ActivityIndicator color={COLORS.white} size="small" />
        ) : (
          <Text style={styles.buttonText}>{translate("Continue")}</Text>
        )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scroll: {
    padding: SPACING.xxl,
    paddingTop: 60,
  },
  header: {
    marginBottom: 32,
  },
  title: {
    ...FONTS.h1,
    fontSize: 24,
  },
  subtitle: {
    ...FONTS.caption,
    fontSize: 14,
    marginTop: 4,
  },
  button: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    ...FONTS.semibold,
    color: COLORS.white,
    fontSize: 15,
  },
  
  /* Desktop Layout Styles */
  desktopScroll: {
    alignItems: 'center',
  },
  desktopFormContainer: {
    width: '100%',
    maxWidth: 500,
    backgroundColor: COLORS.surface,
    padding: SPACING.xxl,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginTop: 40,
  }
});
