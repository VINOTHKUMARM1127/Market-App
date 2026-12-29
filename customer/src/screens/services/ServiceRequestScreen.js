import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { SkeletonBlock, SkeletonLine, SkeletonRegion } from '../../components/Skeleton';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { showAlert } from '../../lib/alert';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import DynamicForm, { DynamicFormSkeleton } from '../../components/DynamicForm';
import { appointmentISO } from '../../../../shared/appointment';
import ServiceBack from '../../components/ServiceBack';
import RequireLogin from '../../components/RequireLogin';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

/**
 * Service request form — rule 4.5:
 * Fields from form_field_config where form_name = 'service_request'.
 * No cart, no checkout, no price display. Just writes to service_requests.
 */
export default function ServiceRequestScreen({ route, navigation }) {
  useCustomerLanguage();
  const serviceId = route.params?.serviceId || route.params?.service?.id;
  const [service, setService] = useState(null);
  const [serviceLookup, setServiceLookup] = useState('loading');
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const { profile } = useSelector((state) => state.auth);
  const activeColor = COLORS.service;
  const [fields, setFields] = useState([]);
  const [addresses, setAddresses] = useState([]);
  useEffect(() => {
    let active = true;
    setAddresses([]);
    if (profile?.id) supabase.from('addresses').select('id,address_text').eq('user_id', profile.id)
      .order('is_default', { ascending: false }).then(({ data }) => { if (active) setAddresses(data || []); });
    return () => { active = false; };
  }, [profile?.id]);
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
      showAlert(translate("Sign In Required"), translate("Please sign in to submit a service request."));
      return;
    }
    if (!service || service.id !== serviceId) {
      showAlert(translate("Error"), translate("Service details are missing."));
      return;
    }

    const phone = (values.phone || profile.phone || '').trim();
    const address = (values.address || '').trim();
    if (!phone || !address) {
      showAlert(translate("Required Details"), translate("Enter a phone number and service address."));
      return;
    }

    submitInProgress.current = true;
    setSubmitting(true);
    try {
      const required = fields.filter(f => f.is_mandatory && !['name','service_type','address','phone'].includes(f.field_name));
      if (!fields.length || required.some(f => !String(values[f.field_name] ?? '').trim()))
        throw Error(translate("Please complete all required fields."));
      const timeVisible = fields.some(f => f.field_name === 'preferred_time');
      const preferredTime = appointmentISO(values.preferred_date,
        timeVisible || !values.preferred_date ? values.preferred_time : '09:00');
      const { data, error } = await supabase
        .from('service_requests')
        .insert({
          customer_id: profile.id,
          category_id: service.id,
          phone,
          address,
          preferred_time: preferredTime,
          notes: [route.params?.offering, values.description].filter(Boolean).join(' · '),
        })
        .select()
        .single();

      if (error) throw error;
      setSubmitting(false);
      navigation.replace('ServiceConfirmation', { requestId: data.id, serviceName: route.params?.offering || service.name });
    } catch (err) {
      showAlert(translate("Error"), translate(err.message));
      submitInProgress.current = false;
      setSubmitting(false);
    }
  }

  if (!service && serviceLookup === 'loading') {
    return (
      <RequireLogin>
        <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
          <SkeletonRegion label={translate("Loading service details")}>
            <View style={[styles.serviceInfo, { borderLeftColor: COLORS.borderLight }]}>
              <SkeletonLine width="65%" height={14} lineHeight={24} />
              <SkeletonLine width="91%" /><SkeletonLine width="59%" />
            </View>
          </SkeletonRegion>
          <DynamicFormSkeleton />
          <SkeletonRegion label={translate("Loading request action")} style={{ marginTop: SPACING.xl }}>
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
              {serviceLookup === 'error' ? translate("Could not load the service") : translate("Service not found")}
            </Text>
            <TouchableOpacity accessibilityRole="button"
              style={[styles.submitBtn, { backgroundColor: activeColor, paddingHorizontal: SPACING.xl }]}
              onPress={() => serviceLookup === 'error' ? setLookupAttempt((value) => value + 1)
                : navigation.getState().index > 0 ? navigation.goBack() : navigation.navigate('HomeTab', { screen: 'ServiceCategories' })}
            >
              <Text style={styles.submitText}>{serviceLookup === 'error' ? translate("Retry") : translate("Browse services")}</Text>
            </TouchableOpacity>
      </View>
    );
  }

  return (
    <RequireLogin>
      <ServiceBack />
      <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
        <View style={[styles.serviceInfo, { borderLeftColor: activeColor }]}>
          <Text style={styles.serviceName}>{route.params?.offering || service.name}</Text>
          <Text style={styles.serviceNote}>{translate("Enter your contact details. Choose a preferred appointment in Indian time.")}</Text>
        </View>

        {addresses.map(a => <TouchableOpacity key={a.id} onPress={() => handleChange('address', a.address_text)}>
          <Text style={{ padding: 10, color: activeColor }}>{translate("Use address ·")} {a.address_text}</Text></TouchableOpacity>)}
        <DynamicForm
          onFields={setFields}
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
            <Text style={styles.submitText}>{translate("Submit Request")}</Text>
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
