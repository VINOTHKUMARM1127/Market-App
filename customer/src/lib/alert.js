// src/lib/alert.js — Native implementation
// On native, simply delegates to React Native's Alert.alert with identical arguments
import { Alert } from 'react-native';

export function showAlert(title, message, buttons, options) {
  Alert.alert(title, message, buttons, options);
}
