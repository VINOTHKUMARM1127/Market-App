import AppointmentPicker, { Calendar } from '../../../../shared/AppointmentPicker';
import { indiaSlot, appointmentISO, displaySlot } from '../../../../shared/appointment';
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, Linking, TouchableOpacity } from 'react-native';
import { useLiveList } from '../../lib/useLiveList';
import { readPages } from '../../lib/pages';
import { useSelector } from 'react-redux';
import RefreshButton from '../../components/RefreshButton';
import ScreenStatus from '../../components/ScreenStatus';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { format, isValid, addHours, startOfHour } from 'date-fns';
import supabase from '../../lib/supabase';
import { Alert } from '../../lib/alert';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function ServiceProviderDashboardScreen() {
  const { serviceProvider } = useSelector((state) => state.auth);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const latest = React.useRef(0);
  const [day, setDay] = useState(() => indiaSlot().date);
  const [defaultTime] = useState(() => addHours(startOfHour(new Date()), 2));
  const [filter, setFilter] = useState('All');
  const [jobs, setJobs] = useState([]);
  const [appointments, setAppointments] = useState({});
  const [busy, setBusy] = useState(null);
  const [categoryError, setCategoryError] = useState(null);
  const [jobError, setJobError] = useState(null);
  const [jobActionError, setJobActionError] = useState(null);
  const [requiresUpdate, setRequiresUpdate] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!serviceProvider?.id) return;
    const id = ++latest.current;
    setLoading(true);
    setCategoryError(null);
    setJobError(null);

    const [categoriesResult, jobsResult] = await Promise.allSettled([
      withTimeout(supabase.from('service_provider_categories').select('category:categories(name)').eq('provider_id', serviceProvider.id)),
      readPages(() => supabase.from('service_requests')
        .select('id,status,provider_response,preferred_time,scheduled_at,address,phone,notes,category:categories(name)', { count: 'exact' })
        .eq('provider_id', serviceProvider.id).order('created_at', { ascending: false }).order('id'), 50),
    ]);
    if (latest.current !== id) return;
    const categoryFailure = categoriesResult.status === 'rejected' ? categoriesResult.reason : categoriesResult.value.error;
    const jobFailure = jobsResult.status === 'rejected' ? jobsResult.reason : null;
    const legacy = ['42703', 'PGRST204'].includes(jobFailure?.code) &&
      /provider_response|scheduled_at/.test(jobFailure?.message);

    if (categoryFailure) setCategoryError(categoryFailure.message);
    else setCategories((categoriesResult.value.data || []).map((row) => row.category?.name).filter(Boolean));
    setRequiresUpdate(legacy);
    if (jobFailure && !legacy) setJobError(jobFailure.message);
    if (!jobFailure) setJobs(jobsResult.value);
    setLoading(false);
  }, [serviceProvider?.id]);

  useLiveList('service_requests', 'provider_id', serviceProvider?.id, loadDashboard);
  const visible = jobs.filter(job => {
    if (filter === 'All') return true;
    if (filter === 'Pending') return ['pending','contacted'].includes(job.status);
    if (filter === 'Completed') return job.status === 'completed';
    if (filter === 'Calendar') return job.status === 'in_progress' && job.scheduled_at && indiaSlot(job.scheduled_at).date === day;
    if (job.status !== 'in_progress') return false;
    const upcoming = job.scheduled_at && Date.parse(job.scheduled_at) > Date.now();
    return filter === 'Accepted' ? upcoming : !upcoming;
  });
  if (filter === 'Calendar') visible.sort((a,b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
  const open = url => Linking.openURL(url).catch(() => Alert.alert('Could not open this link'));


  function appointmentDate(job) {
    const time = job.scheduled_at || job.preferred_time;
    return appointments[job.id] ?? indiaSlot(time || defaultTime);
  }

  async function updateJob(job, action) {
    if (busy) return;
    let scheduledAt = null;
    if (action === 'accept' || action === 'reschedule') {
      try {
        const { date, time } = appointmentDate(job);
        scheduledAt = appointmentISO(date, time);
        if (!scheduledAt) throw Error();
      } catch {
        setJobActionError({ id: job.id, message: 'Choose a future appointment date and time.' });
        return;
      }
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
      <View style={styles.tagsContainer}>
        {['All','Pending','Accepted','Ongoing','Completed','Calendar'].map(label => (
          <TouchableOpacity key={label} style={[styles.tag, filter === label && { backgroundColor: COLORS.brand }]}
            accessibilityRole="button" accessibilityState={{ selected: filter === label }} onPress={() => setFilter(label)}>
            <Text style={[styles.tagText, filter === label && { color: '#fff' }]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {filter === 'Calendar' && <Calendar accent={COLORS.brand} date={day} onPick={setDay}
        events={jobs.filter(j => j.status === 'in_progress' && j.scheduled_at).map(j => j.scheduled_at)} />}
      {requiresUpdate && <ScreenStatus message="Service jobs require the marketplace database update." />}
      {Boolean(jobError) && <ScreenStatus message={jobError} onRetry={loadDashboard} />}
      {!requiresUpdate && !jobError && visible.length === 0 && (
        loading ? <ScreenStatus loading message="Loading jobs…" /> : <Text style={styles.emptyText}>No matching jobs.</Text>
      )}
      {!requiresUpdate && !jobError && visible.map((job) => (
        <View key={job.id} style={styles.categoriesCard}>
          <Text style={styles.statusTitle}>{job.category?.name || 'Service request'}</Text>
          <Text style={styles.statusDesc}>{job.status.replace(/_/g, ' ')}</Text>
          {jobActionError?.id === job.id && (
            <Text accessibilityRole="alert" style={styles.errorText}>{jobActionError.message}</Text>
          )}
          {job.address && <Text accessibilityRole="link" style={styles.tagText}
            onPress={() => open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(job.address))}>Map · {job.address}</Text>}
          {job.phone && <Text accessibilityRole="link" style={styles.tagText}
            onPress={() => open('tel:' + job.phone.replace(/[^+0-9]/g,''))}>Call · {job.phone}</Text>}
          {Boolean(job.notes) && <Text style={styles.statusDesc}>{job.notes}</Text>}
          {job.scheduled_at && (
            <Text style={styles.statusDesc}>Appointment {displaySlot(job.scheduled_at)}</Text>
          )}
          {((job.status === 'contacted' && job.provider_response === 'pending') ||
            (job.status === 'in_progress' && job.provider_response === 'accepted')) && (
            <>
              <AppointmentPicker {...appointmentDate(job)} accent={COLORS.brand}
                onChange={(date, time) => setAppointments(current => ({ ...current, [job.id]: { date, time } }))} />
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
