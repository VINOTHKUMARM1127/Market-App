import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { showAlert } from '../../lib/alert';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import DynamicForm from '../../components/DynamicForm';
import RequireLogin from '../../components/RequireLogin';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

/**
 * Service request form — rule 4.5:
 * Fields from form_field_config where form_name = 'service_request'.
 * No cart, no checkout, no price display. Just writes to service_requests.
 */
export default function ServiceRequestScreen({ route, navigation }) {
  const { service } = route.params || {};
  const { profile } = useSelector((state) => state.auth);
  const activeColor = useSelector(selectActiveColor);
  const [values, setValues] = useState({});
  const [submitting, setSubmitting] = useState(false);

  function handleChange(field, value) {
    setValues((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit() {
    if (!profile?.id) {
      showAlert('Sign In Required', 'Please sign in to submit a service request.');
      return;
    }
    if (!service?.id) {
      showAlert('Error', 'Service details are missing.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase
        .from('service_requests')
        .insert({
          customer_id: profile.id,
          category_id: service.id,
          phone: values.phone || profile.phone,
          address: values.address || '',
          preferred_time: values.preferred_date ? new Date(values.preferred_date).toISOString() : null,
          notes: values.description || '',
        })
        .select()
        .single();

      if (error) throw error;
      // Do not reset submitting state on success, to avoid flicker during navigation
      navigation.replace('ServiceConfirmation', { requestId: data.id, serviceName: service.name });
    } catch (err) {
      showAlert('Error', err.message);
      setSubmitting(false);
    }
  }

  if (!service) {
    return (
      <View style={styles.center}>
        <Text style={[styles.serviceName, { marginBottom: SPACING.md }]}>Service Not Found</Text>
        <TouchableOpacity
          style={[styles.submitBtn, { backgroundColor: activeColor, paddingHorizontal: SPACING.xl }]}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.submitText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <RequireLogin>
      <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
        <View style={[styles.serviceInfo, { borderLeftColor: activeColor }]}>
          <Text style={styles.serviceName}>{service.name}</Text>
          <Text style={styles.serviceNote}>Fill in the details below and we'll connect you with a provider.</Text>
        </View>

        <DynamicForm
          formName="service_request"
          values={values}
          onChange={handleChange}
          themeColor={activeColor}
        />

        <TouchableOpacity
          style={[styles.submitBtn, { backgroundColor: activeColor }, submitting && styles.disabled]}
          onPress={handleSubmit}
          disabled={submitting}
          activeOpacity={0.7}
        >
          {submitting ? (
            <ActivityIndicator color={COLORS.white} />
          ) : (
            <Text style={styles.submitText}>Submit Request</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </RequireLogin>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.bg, padding: SPACING.xl },
  scroll: { padding: SPACING.xl, paddingBottom: 60 },
  serviceInfo: { padding: SPACING.lg, backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, borderLeftWidth: 4, marginBottom: SPACING.xxl },
  serviceName: { ...FONTS.h3 },
  serviceNote: { ...FONTS.caption, marginTop: 4, lineHeight: 18 },
  submitBtn: { paddingVertical: 14, borderRadius: RADIUS.md, alignItems: 'center', marginTop: SPACING.xxl },
  submitText: { ...FONTS.semibold, color: COLORS.white, fontSize: 15 },
  disabled: { opacity: 0.6 },
});
