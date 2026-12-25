// src/lib/alert.web.js — Web implementation
// Renders a proper in-app modal dialog using React Native components.
// Buttons with onPress callbacks fire their callbacks.
// Supports stacked/sequential alerts via a queue.
// Requires AlertProvider mounted once near the root in App.js.

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Modal, Pressable,
} from 'react-native';

const AlertContext = createContext(null);

let _showAlert = () => {};

import { translate } from './language';
export function showAlert(title, message, buttons, options) {
  title = translate(title);
  message = translate(message);
  buttons = buttons?.map(b => ({ ...b, text: translate(b.text) }));
  _showAlert(title, message, buttons, options);
}

export function AlertProvider({ children }) {
  const [queue, setQueue] = useState([]);
  const current = queue[0] || null;

  const enqueue = useCallback((title, message, buttons, options) => {
    const normalizedButtons = buttons && buttons.length > 0
      ? buttons
      : [{ text: 'OK' }];
    setQueue((prev) => [...prev, { title, message, buttons: normalizedButtons, options }]);
  }, []);

  useEffect(() => {
    _showAlert = enqueue;
    return () => { _showAlert = () => {}; };
  }, [enqueue]);

  const dismiss = useCallback((callback) => {
    setQueue((prev) => prev.slice(1));
    if (callback) {
      // Small delay to allow modal dismiss animation
      setTimeout(callback, 50);
    }
  }, []);

  const handleBackdrop = useCallback(() => {
    if (!current) return;
    const cancelBtn = current.buttons.find(
      (b) => b.style === 'cancel'
    );
    if (cancelBtn) {
      dismiss(cancelBtn.onPress);
    }
  }, [current, dismiss]);

  // Escape key to dismiss (if cancel button exists)
  useEffect(() => {
    if (!current) return;
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        const cancelBtn = current.buttons.find((b) => b.style === 'cancel');
        if (cancelBtn) {
          dismiss(cancelBtn.onPress);
        } else if (current.buttons.length === 1) {
          dismiss(current.buttons[0].onPress);
        }
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [current, dismiss]);

  return (
    <>
      {children}
      {current && (
        <Modal transparent animationType="fade" visible={true} onRequestClose={handleBackdrop}>
          <Pressable style={styles.backdrop} onPress={handleBackdrop}>
            <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
              {current.title ? (
                <Text style={styles.title}>{current.title}</Text>
              ) : null}
              {current.message ? (
                <Text style={styles.message}>{current.message}</Text>
              ) : null}
              <View style={styles.buttonRow}>
                {current.buttons.map((btn, i) => {
                  const isDestructive = btn.style === 'destructive';
                  const isCancel = btn.style === 'cancel';
                  return (
                    <TouchableOpacity
                      key={i}
                      style={[
                        styles.button,
                        isCancel && styles.cancelButton,
                        isDestructive && styles.destructiveButton,
                        current.buttons.length === 1 && styles.singleButton,
                      ]}
                      onPress={() => dismiss(btn.onPress)}
                      role="button"
                      accessibilityLabel={btn.text}
                    >
                      <Text
                        style={[
                          styles.buttonText,
                          isCancel && styles.cancelButtonText,
                          isDestructive && styles.destructiveButtonText,
                        ]}
                      >
                        {btn.text}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dialog: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 24,
    maxWidth: 400,
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#131b2e',
    marginBottom: 8,
    fontFamily: 'PlusJakartaSans_700Bold',
  },
  message: {
    fontSize: 14,
    color: '#3d4a3d',
    lineHeight: 20,
    marginBottom: 20,
    fontFamily: 'PlusJakartaSans_400Regular',
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  button: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#006e2f',
    minWidth: 72,
    alignItems: 'center',
  },
  singleButton: {
    flex: 1,
  },
  cancelButton: {
    backgroundColor: '#f0f5f2',
  },
  destructiveButton: {
    backgroundColor: '#ba1a1a',
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    fontFamily: 'PlusJakartaSans_600SemiBold',
  },
  cancelButtonText: {
    color: '#3d4a3d',
  },
  destructiveButtonText: {
    color: '#ffffff',
  },
});
