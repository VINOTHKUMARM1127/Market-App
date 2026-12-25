import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from './Skeleton';
import AppointmentPicker from '../../../shared/AppointmentPicker';
import { useLanguage } from '../lib/language';
import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, Switch, StyleSheet, TouchableOpacity } from 'react-native';
import supabase from '../lib/supabase';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';

/**
 * DynamicForm — reads form_field_config from DB.
 * Mandatory/visible fields are driven by admin panel FormFieldConfig.jsx.
 * No hardcoded field list — rule 4.5.
 */
export default function DynamicForm({ formName, values, onChange, themeColor, hiddenFields = [], onFields }) {
  const { selected, t } = useLanguage();
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const current = result?.formName === formName && result.attempt === attempt ? result : null;

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await supabase
          .from('form_field_config')
          .select('*')
          .eq('form_name', formName)
          .eq('is_visible', true)
          .order('sort_order');
        if (active && !error) onFields?.(data);
        if (active) setResult({ formName, attempt, fields: data || [], error: Boolean(error) });
      } catch {
        if (active) setResult({ formName, attempt, fields: [], error: true });
      }
    }
    load();
    return () => { active = false; };
  }, [formName, attempt]);

  if (!current) return <DynamicFormSkeleton />;
  if (current.error) return (
    <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(attempt + 1)}>
      <Text accessibilityRole="alert" style={styles.error}>{translate("Could not load the form. Tap to retry.")}</Text>
    </TouchableOpacity>
  );

  const appointment = current.fields.filter(f => formName === 'service_request' &&
    ['preferred_date', 'preferred_time'].includes(f.field_name) && !hiddenFields.includes(f.field_name));
  return (
    <View style={styles.container}>
      {current.fields.filter((field) => !hiddenFields.includes(field.field_name) && (!appointment.includes(field) || field === appointment[0])).map((field) => (
        <View key={field.id} style={styles.fieldGroup}>
          <Text style={styles.label}>
            {appointment.includes(field) ? t('Preferred appointment') : t(field.field_label)}
            {(field.is_mandatory || (appointment.includes(field) && appointment.some(f => f.is_mandatory))) && <Text style={styles.required}> *</Text>}
          </Text>
          {appointment.includes(field) ? <AppointmentPicker
            date={values.preferred_date} time={values.preferred_time} accent={themeColor}
            translate={t} locale={selected === 'ta' ? 'ta-IN' : 'en-IN'}
            showTime={appointment.some(f => f.field_name === 'preferred_time')}
            clearable={!appointment.some(f => f.is_mandatory)}
            onChange={(date, time) => { onChange('preferred_date', date); onChange('preferred_time', time); }} />
            : renderField(field, values, onChange, themeColor)}
        </View>
      ))}
    </View>
  );
}

export function DynamicFormSkeleton() {
  useCustomerLanguage();
  return (
    <SkeletonRegion label={translate("Loading form fields")}>
      <View style={styles.container}>
        <SkeletonRows count={3} renderRow={(index) => (
          <View style={styles.fieldGroup}>
            <SkeletonLine width={index === 1 ? 103 : 77} />
            <SkeletonBlock height={44} radius={RADIUS.md} />
          </View>
        )} />
      </View>
    </SkeletonRegion>
  );
}

function renderField(field, values, onChange, themeColor) {
  const value = values[field.field_name] || '';

  switch (field.field_type) {
    case 'textarea':
      return (
        <TextInput
          style={[styles.input, styles.textarea]}
          value={value}
          onChangeText={(text) => onChange(field.field_name, text)}
          placeholder={translate(field.field_label)}
          placeholderTextColor={COLORS.textMuted}
          multiline
          numberOfLines={3}
        />
      );
    case 'phone':
      return (
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={(text) => onChange(field.field_name, text)}
          placeholder={translate(field.field_label)}
          placeholderTextColor={COLORS.textMuted}
          keyboardType="phone-pad"
        />
      );
    case 'email':
      return (
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={(text) => onChange(field.field_name, text)}
          placeholder={translate(field.field_label)}
          placeholderTextColor={COLORS.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
        />
      );
    case 'number':
      return (
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={(text) => onChange(field.field_name, text)}
          placeholder={translate(field.field_label)}
          placeholderTextColor={COLORS.textMuted}
          keyboardType="numeric"
        />
      );
    case 'select':
      // Simple text input for now — could use a picker
      return (
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={(text) => onChange(field.field_name, text)}
          placeholder={translate("Select {0}", [field.field_label])}
          placeholderTextColor={COLORS.textMuted}
        />
      );
    default: // text
      return (
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={(text) => onChange(field.field_name, text)}
          placeholder={translate(field.field_label)}
          placeholderTextColor={COLORS.textMuted}
        />
      );
  }
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.lg,
  },
  fieldGroup: {
    gap: SPACING.xs,
  },
  label: {
    ...FONTS.medium,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  required: {
    color: COLORS.danger,
  },
  input: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    color: COLORS.textPrimary,
    fontSize: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  textarea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  error: { ...FONTS.caption, color: COLORS.danger, paddingVertical: SPACING.lg },
});
