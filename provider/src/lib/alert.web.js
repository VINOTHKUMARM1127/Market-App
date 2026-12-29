import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, FONTS, RADIUS, SPACING } from '../constants/theme';

let notify = () => {};

export const Alert = { alert: (...args) => notify(...args) };

export function AlertProvider({ children }) {
  const [queue, setQueue] = useState([]);
  const current = queue[0];

  useEffect(() => {
    notify = (title, message, buttons = [{ text: 'OK' }]) => {
      setQueue((items) => [...items, { title, message, buttons }]);
    };
    return () => { notify = () => {}; };
  }, []);

  const close = (action) => {
    setQueue((items) => items.slice(1));
    action?.onPress?.();
  };

  return (
    <>
      {children}
      {current && (
        <Modal transparent animationType="fade" visible
          onRequestClose={() => close(current.buttons.find((action) => action.style === 'cancel'))}
        >
          <View style={styles.backdrop}>
            <View accessibilityRole="alert" style={styles.dialog}>
              <Text style={FONTS.h2}>{current.title}</Text>
              {Boolean(current.message) && <Text style={styles.message}>{current.message}</Text>}
              <View style={styles.actions}>
                {current.buttons.map((action) => (
                  <Pressable
                    key={action.text}
                    accessibilityRole="button"
                    onPress={() => close(action)}
                    style={[
                      styles.button,
                      action.style === 'cancel' && styles.cancel,
                      action.style === 'destructive' && styles.destructive,
                    ]}
                  >
                    <Text style={[FONTS.semibold, action.style === 'destructive' && styles.destructiveText]}>{action.text}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.lg, backgroundColor: COLORS.overlay },
  dialog: { width: '100%', maxWidth: 420, padding: SPACING.xxl, gap: SPACING.md, backgroundColor: COLORS.surface, borderRadius: RADIUS.lg },
  message: { ...FONTS.regular, color: COLORS.textSecondary, lineHeight: 21 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: SPACING.sm },
  button: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, backgroundColor: COLORS.brand, borderRadius: RADIUS.sm },
  cancel: { backgroundColor: COLORS.surfaceLight },
  destructive: { backgroundColor: COLORS.danger },
  destructiveText: { color: COLORS.white },
});
