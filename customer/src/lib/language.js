import tamil from './tamil';
import { useSyncExternalStore } from 'react';
import { SecureStoreAdapter } from './supabase';

const key = 'door2life.language';
let language = 'en';
let edited = false;
let pendingSave = Promise.resolve();
const listeners = new Set();
const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };
function update(value) {
  language = value;
  listeners.forEach(fn => fn());
}
SecureStoreAdapter.getItem(key).then(saved => {
  if (!edited && saved === 'ta') update(saved);
}).catch(() => {});
export async function setLanguage(next) {
  if (!['en','ta'].includes(next)) throw Error('Unknown language');
  edited = true;
  update(next);
  // Serialize native keychain writes when the user switches languages quickly.
  pendingSave = pendingSave.catch(() => {}).then(async () => {
    await SecureStoreAdapter.setItem(key, next);
    if (await SecureStoreAdapter.getItem(key) !== next) throw Error('Language was not saved');
  });
  await pendingSave;
}
const labels = {
  ...tamil,
  'Home': 'முகப்பு', 'Categories': 'வகைகள்', 'Cart': 'கூடை', 'Orders': 'ஆர்டர்கள்',
  'Profile': 'சுயவிவரம்', 'My Activity': 'என் செயல்பாடுகள்', 'Wishlist': 'விருப்பங்கள்',
  'Addresses': 'முகவரிகள்', 'Reviews': 'மதிப்புரைகள்', 'Settings': 'அமைப்புகள்',
  'Notifications': 'அறிவிப்புகள்', 'Help & Support': 'உதவி மற்றும் ஆதரவு', 'Language': 'மொழி',
  'Privacy & Security': 'தனியுரிமை மற்றும் பாதுகாப்பு', 'Manage your data preferences': 'தரவு விருப்பங்களை நிர்வகிக்கவும்',
  'My Addresses': 'என் முகவரிகள்', 'Add Address': 'முகவரி சேர்க்க', 'Support': 'உதவி', 'Contact': 'தொடர்பு',
  'Edit': 'திருத்து', 'Edit Profile': 'சுயவிவரத்தைத் திருத்து', 'Cancel': 'ரத்து செய்',
  'Save Changes': 'சேமி', 'Log Out': 'வெளியேறு', 'Select Language': 'மொழியைத் தேர்ந்தெடுக்கவும்',
};
// Keep catalog and customer content out of the dictionary lookup.
export function translate(label, values) {
  const pattern = language === 'ta' && Object.hasOwn(labels, label) ? labels[label] : label;
  if (!values || typeof pattern !== 'string') return pattern;
  return pattern.replace(/\{(\d+)\}/g, (_, i) => String(values[i] ?? ''));
}
export function useLanguage() {
  const selected = useSyncExternalStore(subscribe, () => language, () => 'en');
  return { selected, t: translate };
}
