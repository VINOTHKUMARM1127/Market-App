import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TextInput, TouchableOpacity } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import RefreshButton from '../../components/RefreshButton';
import ScreenStatus from '../../components/ScreenStatus';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { format, isValid, parse } from 'date-fns';
import supabase from '../../lib/supabase';
import { Alert } from '../../lib/alert';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function ServiceProviderDashboardScreen() {
  const { serviceProvider } = useSelector((state) => state.auth);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState([]);
  const [appointments, setAppointments] = useState({});
  const [busy, setBusy] = useState(null);
  const [categoryError, setCategoryError] = useState(null);
  const [jobError, setJobError] = useState(null);
  const [jobActionError, setJobActionError] = useState(null);
  const [requiresUpdate, setRequiresUpdate] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!serviceProvider?.id) return;
    setLoading(true);
    setCategoryError(null);
    setJobError(null);

    const [categoriesResult, jobsResult] = await Promise.allSettled([
      withTimeout(supabase.from('service_provider_categories').select('category:categories(name)').eq('provider_id', serviceProvider.id)),
      withTimeout(supabase.from('service_requests')
        .select('id, status, provider_response, preferred_time, scheduled_at, address, phone, notes, category:categories(name)')
        .eq('provider_id', serviceProvider.id).order('created_at', { ascending: false })),
    ]);
    const categoryFailure = categoriesResult.status === 'rejected' ? categoriesResult.reason : categoriesResult.value.error;
    const jobFailure = jobsResult.status === 'rejected' ? jobsResult.reason : jobsResult.value.error;
    const legacy = ['42703', 'PGRST204'].includes(jobFailure?.code) &&
      /provider_response|scheduled_at/.test(jobFailure?.message);

    if (categoryFailure) setCategoryError(categoryFailure.message);
    else setCategories((categoriesResult.value.data || []).map((row) => row.category?.name).filter(Boolean));
    setRequiresUpdate(legacy);
    if (jobFailure && !legacy) setJobError(jobFailure.message);
    if (!jobFailure) setJobs(jobsResult.value.data || []);
    setLoading(false);
  }, [serviceProvider?.id]);

  useFocusEffect(useCallback(() => {
    loadDashboard();
  }, [loadDashboard]));

  function appointmentText(job) {
    const time = job.scheduled_at || job.preferred_time;
    return appointments[job.id] ?? (time ? format(new Date(time), 'dd/MM/yyyy HH:mm') : '');
  }

  async function updateJob(job, action) {
    if (busy) return;
    let scheduledAt = null;
    if (action === 'accept' || action === 'reschedule') {
      const date = parse(appointmentText(job).trim(), 'dd/MM/yyyy HH:mm', new Date());
      if (!isValid(date) || date <= new Date()) {
        setJobActionError({ id: job.id, message: 'Enter a future appointment as DD/MM/YYYY HH:mm.' });
        return;
      }
      scheduledAt = date.toISOString();
    }

    setBusy(job.id);
    setJobActionError(null);
    try {
      const rpc = ['reschedule', 'release'].includes(action) ? 'change_service_appointment' : 'update_service_job';
      const { error } = await withTimeout(supabase.rpc(rpc, {
        p_request_id: job.id, p_action: action, p_scheduled_at: scheduledAt,
      }));
      if (error) throw error;
      setAppointments((current) => {
        const updated = { ...current };
        delete updated[job.id];
        return updated;
      });
      await loadDashboard();
    } catch (error) {
      setJobActionError({ id: job.id, message: error.message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView 
      style={styles.container} 
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadDashboard} tintColor={COLORS.brand} />}
    >
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.name}>{serviceProvider?.name || 'Service Provider'}</Text>
        <RefreshButton loading={loading} onPress={loadDashboard} />
      </View>

      <View style={styles.statusCard}>
        <View style={styles.statusHeader}>
          <Text style={styles.statusTitle}>Account Status</Text>
          <View style={[styles.badge, { backgroundColor: COLORS.success + '20', borderColor: COLORS.success }]}>
            <Text style={[styles.badgeText, { color: COLORS.success }]}>
              {serviceProvider?.status?.toUpperCase() || 'APPROVED'}
            </Text>
          </View>
        </View>
        <Text style={styles.statusDesc}>
          Your account is active and visible to customers looking for services.
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Your Services</Text>
      <View style={styles.categoriesCard}>
        {categoryError ? (
          <Text accessibilityRole="alert" style={styles.errorText}>{categoryError}</Text>
        ) : categories.length > 0 ? (
          <View style={styles.tagsContainer}>
            {categories.map((cat, idx) => (
              <View key={idx} style={styles.tag}>
                <Text style={styles.tagText}>{cat}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.emptyText}>{loading ? 'Loading services…' : 'No services registered'}</Text>
        )}
      </View>
      
      <Text style={styles.sectionTitle}>Service Jobs</Text>
      {requiresUpdate && <ScreenStatus message="Service jobs require the marketplace database update." />}
      {jobError && <ScreenStatus message={jobError} onRetry={loadDashboard} />}
      {!requiresUpdate && !jobError && jobs.length === 0 && (
        loading ? <ScreenStatus loading message="Loading jobs…" /> : <Text style={styles.emptyText}>No assigned jobs yet.</Text>
      )}
      {!requiresUpdate && !jobError && jobs.map((job) => (
        <View key={job.id} style={styles.categoriesCard}>
          <Text style={styles.statusTitle}>{job.category?.name || 'Service request'}</Text>
          <Text style={styles.statusDesc}>{job.status.replace(/_/g, ' ')}</Text>
          {jobActionError?.id === job.id && (
            <Text accessibilityRole="alert" style={styles.errorText}>{jobActionError.message}</Text>
          )}
          {job.address && <Text style={styles.statusDesc}>{job.address}</Text>}
          {job.phone && <Text style={styles.statusDesc}>{job.phone}</Text>}
          {job.notes && <Text style={styles.statusDesc}>{job.notes}</Text>}
          {job.scheduled_at && (
            <Text style={styles.statusDesc}>Appointment {format(new Date(job.scheduled_at), 'dd MMM yyyy, HH:mm')}</Text>
          )}
          {((job.status === 'contacted' && job.provider_response === 'pending') ||
            (job.status === 'in_progress' && job.provider_response === 'accepted')) && (
            <>
              <TextInput
                autoCapitalize="none"
                accessibilityLabel="Appointment date and time"
                placeholder="DD/MM/YYYY HH:mm"
                placeholderTextColor={COLORS.textSecondary}
                style={styles.appointmentInput}
                value={appointmentText(job)}
                onChangeText={(text) => setAppointments((current) => ({ ...current, [job.id]: text }))}
              />
              <View style={styles.tagsContainer}>
                <TouchableOpacity accessibilityRole="button" disabled={Boolean(busy) || loading} style={styles.tag}
                  onPress={() => updateJob(job, job.status === 'in_progress' ? 'reschedule' : 'accept')}>
                  <Text style={styles.tagText}>{job.status === 'in_progress' ? 'Reschedule' : 'Accept and Schedule'}</Text>
                </TouchableOpacity>
                {job.status === 'in_progress' ? (
                  <>
                    <TouchableOpacity accessibilityRole="button" disabled={Boolean(busy) || loading} style={styles.tag} onPress={() => updateJob(job, 'complete')}>
                      <Text style={styles.tagText}>Mark Complete</Text>
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" disabled={Boolean(busy) || loading} style={styles.tag}
                      onPress={() => Alert.alert('Release service job', 'Staff can assign this request to another provider.', [
                        { text: 'Keep job', style: 'cancel' },
                        { text: 'Release job', style: 'destructive', onPress: () => updateJob(job, 'release') },
                      ])}>
                      <Text style={styles.tagText}>Release for Reassignment</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <TouchableOpacity accessibilityRole="button" disabled={Boolean(busy) || loading} style={styles.tag} onPress={() => updateJob(job, 'decline')}>
                    <Text style={styles.tagText}>Decline</Text>
                  </TouchableOpacity>
                )}
              </View>
            </>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xxl },
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: SPACING.sm, marginBottom: SPACING.xl },
  name: { ...FONTS.h1, fontSize: 24, flexShrink: 1 },
  errorText: { ...FONTS.regular, color: COLORS.danger, marginVertical: SPACING.xs },
  statusCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.xl,
  },
  statusHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.sm },
  statusTitle: { ...FONTS.semibold, fontSize: 16 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADIUS.sm, borderWidth: 1 },
  badgeText: { ...FONTS.bold, fontSize: 10 },
  statusDesc: { ...FONTS.regular, color: COLORS.textSecondary, lineHeight: 20 },
  sectionTitle: { ...FONTS.h3, marginBottom: SPACING.md },
  categoriesCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.xl,
  },
  tagsContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  tag: {
    backgroundColor: COLORS.surfaceLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  appointmentInput: { color: COLORS.textPrimary, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.md, borderRadius: RADIUS.sm, marginVertical: SPACING.md },
  tagText: { ...FONTS.medium, fontSize: 13, color: COLORS.textPrimary },
  emptyText: { ...FONTS.caption, fontStyle: 'italic' },
});
