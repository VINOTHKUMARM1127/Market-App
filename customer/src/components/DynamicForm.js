import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, Switch, StyleSheet } from 'react-native';
import supabase from '../lib/supabase';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';

/**
 * DynamicForm — reads form_field_config from DB.
 * Mandatory/visible fields are driven by admin panel FormFieldConfig.jsx.
 * No hardcoded field list — rule 4.5.
 */
export default function DynamicForm({ formName, values, onChange, themeColor, hiddenFields = [] }) {
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const { data } = await supabase
        .from('form_field_config')
        .select('*')
        .eq('form_name', formName)
        .eq('is_visible', true)
        .order('sort_order');
      setFields(data || []);
      setLoading(false);
    }
    load();
  }, [formName]);

  if (loading) {
    return <Text style={styles.loading}>Loading form...</Text>;
  }

  return (
    <View style={styles.container}>
      {fields.filter((field) => !hiddenFields.includes(field.field_name)).map((field) => (
        <View key={field.id} style={styles.fieldGroup}>
          <Text style={styles.label}>
            {field.field_label}
            {field.is_mandatory && <Text style={styles.required}> *</Text>}
          </Text>
          {renderField(field, values, onChange, themeColor)}
        </View>
      ))}
    </View>
  );
}

function renderField(field, values, onChange, themeColor) {
  const value = values[field.field_name] || '';

  if (field.form_name === 'service_request' && ['preferred_date', 'preferred_time'].includes(field.field_name)) {
    const isDate = field.field_name === 'preferred_date';
    return (
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={(text) => onChange(field.field_name, text)}
        accessibilityLabel={field.field_label}
        placeholder={isDate ? 'DD/MM/YYYY' : 'HH:mm (24-hour)'}
        placeholderTextColor={COLORS.textMuted}
        maxLength={isDate ? 10 : 5}
      />
    );
  }

  switch (field.field_type) {
    case 'textarea':
      return (
        <TextInput
          style={[styles.input, styles.textarea]}
          value={value}
          onChangeText={(text) => onChange(field.field_name, text)}
          placeholder={field.field_label}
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
          placeholder={field.field_label}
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
          placeholder={field.field_label}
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
          placeholder={field.field_label}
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
          placeholder={`Select ${field.field_label}`}
          placeholderTextColor={COLORS.textMuted}
        />
      );
    default: // text
      return (
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={(text) => onChange(field.field_name, text)}
          placeholder={field.field_label}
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
  loading: {
    ...FONTS.caption,
    textAlign: 'center',
    padding: SPACING.xl,
  },
});
