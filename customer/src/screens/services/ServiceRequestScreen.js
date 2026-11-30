import { SkeletonBlock, SkeletonLine, SkeletonRegion } from '../../components/Skeleton';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { showAlert } from '../../lib/alert';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import DynamicForm, { DynamicFormSkeleton } from '../../components/DynamicForm';
import RequireLogin from '../../components/RequireLogin';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

/**
 * Service request form — rule 4.5:
 * Fields from form_field_config where form_name = 'service_request'.
 * No cart, no checkout, no price display. Just writes to service_requests.
 */
export default function ServiceRequestScreen({ route, navigation }) {
  const serviceId = route.params?.serviceId || route.params?.service?.id;
  const [service, setService] = useState(null);
  const [serviceLookup, setServiceLookup] = useState('loading');
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const { profile } = useSelector((state) => state.auth);
  const activeColor = COLORS.service;
  const [values, setValues] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const submitInProgress = useRef(false);

  useEffect(() => {
    let active = true;
    setService(null);
    if (!serviceId) {
      setServiceLookup('missing');
      return;
    }
    setServiceLookup('loading');
    supabase.from('categories').select('id, name')
      .eq('id', serviceId).eq('is_active', true).in('item_type', ['service', 'vehicle_inquiry'])
      .maybeSingle().then(({ data, error }) => {
        if (!active) return;
        setService(data);
        setServiceLookup(error ? 'error' : data ? 'ready' : 'missing');
      }).catch(() => {
        if (active) setServiceLookup('error');
      });
    return () => { active = false; };
  }, [serviceId, lookupAttempt]);

  function handleChange(field, value) {
    setValues((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit() {
    if (submitInProgress.current) return;
    if (!profile?.id) {
      showAlert('Sign In Required', 'Please sign in to submit a service request.');
      return;
    }
    if (!service || service.id !== serviceId) {
      showAlert('Error', 'Service details are missing.');
      return;
    }

    const phone = (values.phone || profile.phone || '').trim();
    const address = (values.address || '').trim();
    if (!phone || !address) {
      showAlert('Required Details', 'Enter a phone number and service address.');
      return;
    }

    submitInProgress.current = true;
    setSubmitting(true);
    try {
      let preferredTime = null;
      if (values.preferred_date) {
        const date = values.preferred_date.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        const time = (values.preferred_time?.trim() || '09:00').match(/^(\d{2}):(\d{2})$/);
        if (!date || !time || Number(time[1]) > 23 || Number(time[2]) > 59) {
          throw new Error('Use DD/MM/YYYY for the date and HH:mm for the time.');
        }
        const [, day, month, year] = date.map(Number);
        const slot = new Date(year, month - 1, day, Number(time[1]), Number(time[2]));
        if (slot.getDate() !== day || slot.getMonth() !== month - 1 || slot <= new Date()) {
          throw new Error('Choose a valid future appointment date.');
        }
        preferredTime = slot.toISOString();
      }
      const { data, error } = await supabase
        .from('service_requests')
        .insert({
          customer_id: profile.id,
          category_id: service.id,
          phone,
          address,
          preferred_time: preferredTime,
          notes: values.description || '',
        })
        .select()
        .single();

      if (error) throw error;
      setSubmitting(false);
      navigation.replace('ServiceConfirmation', { requestId: data.id, serviceName: service.name });
    } catch (err) {
      showAlert('Error', err.message);
      submitInProgress.current = false;
      setSubmitting(false);
    }
  }

  if (!service && serviceLookup === 'loading') {
    return (
      <RequireLogin>
        <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
          <SkeletonRegion label="Loading service details">
            <View style={[styles.serviceInfo, { borderLeftColor: COLORS.borderLight }]}>
              <SkeletonLine width="65%" height={14} lineHeight={24} />
              <SkeletonLine width="91%" /><SkeletonLine width="59%" />
            </View>
          </SkeletonRegion>
          <DynamicFormSkeleton />
          <SkeletonRegion label="Loading request action" style={{ marginTop: SPACING.xl }}>
            <SkeletonBlock height={48} radius={RADIUS.md} />
          </SkeletonRegion>
        </ScrollView>
      </RequireLogin>
    );
  }

  if (!service) {
    return (
      <View style={styles.center}>
            <Text style={[styles.serviceName, { marginBottom: SPACING.md }]}>
              {serviceLookup === 'error' ? 'Could not load the service' : 'Service not found'}
            </Text>
            <TouchableOpacity accessibilityRole="button"
              style={[styles.submitBtn, { backgroundColor: activeColor, paddingHorizontal: SPACING.xl }]}
              onPress={() => serviceLookup === 'error' ? setLookupAttempt((value) => value + 1)
                : navigation.getState().index > 0 ? navigation.goBack() : navigation.navigate('HomeTab', { screen: 'ServiceCategories' })}
            >
              <Text style={styles.submitText}>{serviceLookup === 'error' ? 'Retry' : 'Browse services'}</Text>
            </TouchableOpacity>
      </View>
    );
  }

  return (
    <RequireLogin>
      <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
        <View style={[styles.serviceInfo, { borderLeftColor: activeColor }]}>
          <Text style={styles.serviceName}>{service.name}</Text>
          <Text style={styles.serviceNote}>Enter your contact details. Use DD/MM/YYYY and 24-hour time if you have a preferred appointment.</Text>
        </View>

        <DynamicForm
          formName="service_request"
          hiddenFields={['service_type', 'name']}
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
