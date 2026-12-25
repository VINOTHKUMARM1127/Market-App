import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { functionsErrorMessage } from '../../lib/functionsErrorMessage';
import { showAlert } from '../../lib/alert';
import { COLORS, FONTS, RADIUS, SPACING } from '../../constants/theme';

export const policyTitles = {
  Privacy: 'Privacy policy',
  Terms: 'Terms of service',
  RefundPolicy: 'Refund policy',
  Shipping: 'Shipping policy',
};

const information = {
  Privacy: 'Door2Life uses your contact information, address and location to manage orders, find delivery coverage and arrange services. Closing your customer profile retains order and payment records.',
  Terms: 'Check the store, quantities, delivery address and total before placing an order. Items from different sections can be split into separate orders. Service requests need appointment confirmation.',
  RefundPolicy: 'For a payment problem, open Help & Support and include the order reference. Keep your payment reference for follow-up. Never share a card PIN or one-time code.',
  Shipping: 'Availability depends on the selected delivery address. Delivery charges and platform fees are shown at checkout. Check Orders for tracking and only share the delivery code at handoff.',
};

export default function PolicyScreen({ route }) {
  useCustomerLanguage();
  const [approved, setApproved] = useState(null);
  React.useEffect(() => {
    let active = true;
    setApproved(null);
    supabase.from('app_settings').select('value').eq('key', 'policy_' + route.name).maybeSingle()
      .then(({ data }) => {
        if (active && typeof data?.value === 'string' && data.value.trim()) setApproved(data.value);
      });
    return () => { active = false; };
  }, [route.name]);
  const signedIn = useSelector((state) => Boolean(state.auth.session));
  const [confirmation, setConfirmation] = useState('');
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState(null);
  const inFlight = useRef(false);

  async function closeAccount() {
    if (confirmation !== 'DELETE' || inFlight.current) return;
    inFlight.current = true;
    setClosing(true);
    setError(null);
    try {
      const result = await supabase.functions.invoke('delete-account', { body: { confirmation } });
      if (result.error || !result.data?.success) {
        throw new Error(await functionsErrorMessage(result.error, 'Could not close your account. Try again later.'));
      }
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      setConfirmation('');
      showAlert(translate("Account closed"), signOutError ? translate("Please sign out to finish on this device.") : translate("You have been signed out."));
    } catch (err) {
      setError(err.message);
    } finally {
      setClosing(false);
      inFlight.current = false;
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>{translate(policyTitles[route.name])}</Text>
      <Text style={styles.body}>{approved || translate(information[route.name])}</Text>
      {!approved && <Text style={styles.body}>{translate("The full policy is currently unavailable. Contact Help & Support before ordering if you need clarification.")}</Text>}
      {route.name === 'Privacy' && signedIn && (
        <View style={styles.account}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>{translate("Close your account")}</Text>
          <Text style={styles.body}>{translate("Closing your account removes your customer profile details and blocks sign-in. Order and payment records are retained. Finish any active orders before closing the account.")}</Text>
          <Text style={styles.body}>{translate("Type DELETE to confirm.")}</Text>
          <TextInput accessibilityLabel={translate("Account closure confirmation")} value={confirmation} onChangeText={setConfirmation}
            editable={!closing} autoCapitalize="characters" autoCorrect={false} style={styles.input} />
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <TouchableOpacity accessibilityRole="button" disabled={confirmation !== 'DELETE' || closing}
            onPress={closeAccount} style={[styles.button, (confirmation !== 'DELETE' || closing) && styles.disabled]}>
            <Text style={styles.buttonText}>{closing ? translate("Closing account…") : translate("Close account")}</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: SPACING.xl, paddingBottom: 100 },
  title: { ...FONTS.h1, marginBottom: SPACING.md, color: COLORS.textPrimary },
  account: { marginTop: SPACING.xxl, padding: SPACING.lg, gap: SPACING.md, backgroundColor: COLORS.surface, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.borderLight },
  sectionTitle: { ...FONTS.h3, color: COLORS.textPrimary },
  body: { ...FONTS.regular, color: COLORS.textSecondary },
  input: { color: COLORS.textPrimary, borderColor: COLORS.border, borderWidth: 1, borderRadius: RADIUS.sm, padding: SPACING.md },
  error: { color: COLORS.danger },
  button: { alignSelf: 'flex-start', padding: SPACING.md, borderRadius: RADIUS.sm, backgroundColor: COLORS.danger },
  disabled: { opacity: 0.5 },
  buttonText: { ...FONTS.semibold, color: COLORS.white },
});
