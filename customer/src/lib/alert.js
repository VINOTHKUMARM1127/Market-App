// src/lib/alert.js — Native implementation
// On native, simply delegates to React Native's Alert.alert with identical arguments
import { Alert } from 'react-native';

import { translate } from './language';
export function showAlert(title, message, buttons, options) {
  title = translate(title);
  message = translate(message);
  buttons = buttons?.map(b => ({ ...b, text: translate(b.text) }));
  Alert.alert(title, message, buttons, options);
}
