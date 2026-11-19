import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TextInput, TouchableOpacity } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { fetchServiceProvider } from '../../store/slices/authSlice';
import { format, isValid, parse } from 'date-fns';
import supabase from '../../lib/supabase';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function ServiceProviderDashboardScreen() {
  const dispatch = useDispatch();
  const { profile, serviceProvider } = useSelector((state) => state.auth);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [appointments, setAppointments] = useState({});
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(async () => {
    if (!serviceProvider?.id) return;
    setLoading(true);
    setError(null);
    try {
      const [categoryResult, jobResult] = await Promise.all([
        supabase.from('service_provider_categories').select('category:categories(name)').eq('provider_id', serviceProvider.id),
        supabase.from('service_requests')
          .select('id, status, provider_response, preferred_time, scheduled_at, address, phone, notes, category:categories(name)')
          .eq('provider_id', serviceProvider.id).order('created_at', { ascending: false }),
      ]);
      if (categoryResult.error) throw categoryResult.error;
      if (jobResult.error) throw jobResult.error;
      setCategories(categoryResult.data.map((row) => row.category?.name).filter(Boolean));
      setJobs(jobResult.data);
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }, [serviceProvider?.id]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  function refresh() {
    if (profile?.id) dispatch(fetchServiceProvider(profile.id));
    loadDashboard();
  }

  async function updateJob(job, action) {
    if (busy) return;
    const dateText = appointments[job.id] ?? (
      job.preferred_time ? format(new Date(job.preferred_time), 'dd/MM/yyyy HH:mm') : ''
    );
    let scheduledAt = null;
    if (action === 'accept') {
      const date = parse(dateText.trim(), 'dd/MM/yyyy HH:mm', new Date());
      if (!isValid(date) || date <= new Date()) {
        setError('Enter a future appointment as DD/MM/YYYY HH:mm.');
        return;
      }
      scheduledAt = date.toISOString();
    }

    setBusy(job.id);
    setError(null);
    try {
      const { error } = await supabase.rpc('update_service_job', {
        p_request_id: job.id, p_action: action, p_scheduled_at: scheduledAt,
      });
      if (error) throw error;
      await loadDashboard();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView 
      style={styles.container} 
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={COLORS.brand} />}
    >
      <Text style={styles.greeting}>Welcome back</Text>
      <Text style={styles.name}>{serviceProvider?.name || 'Service Provider'}</Text>

      <View style={styles.statusCard}>
        <View style={styles.statusHeader}>
          <Text style={styles.statusTitle}>Account Status</Text>
          <View style={[styles.badge, { backgroundColor: COLORS.success + '20', borderColor: COLORS.success }]}>
            <Text style={[styles.badgeText, { color: COLORS.success }]}>
              {serviceProvider?.status.toUpperCase() || 'APPROVED'}
            </Text>
          </View>
        </View>
        <Text style={styles.statusDesc}>
          Your account is active and visible to customers looking for services.
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Your Services</Text>
      <View style={styles.categoriesCard}>
        {categories.length > 0 ? (
          <View style={styles.tagsContainer}>
            {categories.map((cat, idx) => (
              <View key={idx} style={styles.tag}>
                <Text style={styles.tagText}>{cat}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.emptyText}>No services registered</Text>
        )}
      </View>
      
      <Text style={styles.sectionTitle}>Service Jobs</Text>
      {error && (
        <View style={styles.categoriesCard}>
          <Text accessibilityRole="alert" style={styles.statusDesc}>{error}</Text>
          <TouchableOpacity onPress={loadDashboard}><Text style={styles.tagText}>Refresh jobs</Text></TouchableOpacity>
        </View>
      )}
      {!loading && jobs.length === 0 && <Text style={styles.emptyText}>No assigned jobs yet.</Text>}
      {jobs.map((job) => (
        <View key={job.id} style={styles.categoriesCard}>
          <Text style={styles.statusTitle}>{job.category?.name || 'Service request'}</Text>
          <Text style={styles.statusDesc}>{job.status.replace(/_/g, ' ')}</Text>
          {job.address && <Text style={styles.statusDesc}>{job.address}</Text>}
          {job.phone && <Text style={styles.statusDesc}>{job.phone}</Text>}
          {job.notes && <Text style={styles.statusDesc}>{job.notes}</Text>}
          {job.scheduled_at && (
            <Text style={styles.statusDesc}>Appointment {format(new Date(job.scheduled_at), 'dd MMM yyyy, HH:mm')}</Text>
          )}
          {job.status === 'contacted' && job.provider_response === 'pending' && (
            <>
              <TextInput
                autoCapitalize="none"
                accessibilityLabel="Appointment date and time"
                placeholder="DD/MM/YYYY HH:mm"
                placeholderTextColor={COLORS.textSecondary}
                style={styles.appointmentInput}
                value={appointments[job.id] ?? (job.preferred_time ? format(new Date(job.preferred_time), 'dd/MM/yyyy HH:mm') : '')}
                onChangeText={(text) => setAppointments((current) => ({ ...current, [job.id]: text }))}
              />
              <View style={styles.tagsContainer}>
                <TouchableOpacity disabled={Boolean(busy)} style={styles.tag} onPress={() => updateJob(job, 'accept')}>
                  <Text style={styles.tagText}>Accept and Schedule</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={Boolean(busy)} style={styles.tag} onPress={() => updateJob(job, 'decline')}>
                  <Text style={styles.tagText}>Decline</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
          {job.status === 'in_progress' && (
            <TouchableOpacity disabled={Boolean(busy)} style={styles.tag} onPress={() => updateJob(job, 'complete')}>
              <Text style={styles.tagText}>Mark Complete</Text>
            </TouchableOpacity>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xxl },
  greeting: { ...FONTS.caption, fontSize: 14 },
  name: { ...FONTS.h1, fontSize: 24, marginBottom: 32 },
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
