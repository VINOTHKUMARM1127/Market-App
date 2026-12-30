// Supabase client — same project as the admin panel
// Uses the SAME URL and anon key; no second project.
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
export const supabaseConfigured = /^https?:\/\//.test(SUPABASE_URL || '') && Boolean(SUPABASE_ANON_KEY);

// expo-secure-store keeps the refresh token in the OS keychain/keystore
// instead of plain AsyncStorage. SecureStore has a ~2048 byte limit per key,
// but a Supabase session (access + refresh token + user data) is often
// larger, so values are transparently split across numbered chunk keys.
const CHUNK_SIZE = 1800;
const countKey = (key) => `${key}_chunks`;

export const SecureStoreAdapter = {
  async getItem(key) {
    if (Platform.OS === 'web') {
      try { return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null; } catch (e) { return null; }
    }
    const countStr = await SecureStore.getItemAsync(countKey(key));
    if (!countStr) return null;
    const count = parseInt(countStr, 10);
    let value = '';
    for (let i = 0; i < count; i++) {
      const part = await SecureStore.getItemAsync(`${key}_${i}`);
      if (part == null) return null;
      value += part;
    }
    return value;
  },
  async setItem(key, value) {
    if (Platform.OS === 'web') {
      // Do not leave for Google when the browser cannot persist the PKCE verifier.
      if (key.endsWith('-code-verifier')) {
        localStorage.setItem(key, value);
        if (localStorage.getItem(key) !== value) throw Error('Storage unavailable');
        return;
      }
      try { localStorage.setItem(key, value); } catch { /* Browser storage is disabled. */ }
      return;
    }
    const chunks = [];
    for (let i = 0; i < value.length; i += CHUNK_SIZE) {
      chunks.push(value.slice(i, i + CHUNK_SIZE));
    }
    const oldCountStr = await SecureStore.getItemAsync(countKey(key));
    const oldCount = oldCountStr ? parseInt(oldCountStr, 10) : 0;
    if (oldCount > chunks.length) {
      await Promise.all(
        Array.from({ length: oldCount - chunks.length }, (_, i) =>
          SecureStore.deleteItemAsync(`${key}_${chunks.length + i}`)
        )
      );
    }
    await Promise.all(chunks.map((chunk, i) => SecureStore.setItemAsync(`${key}_${i}`, chunk)));
    await SecureStore.setItemAsync(countKey(key), String(chunks.length));
  },
  async removeItem(key) {
    if (Platform.OS === 'web') {
      try { typeof localStorage !== 'undefined' && localStorage.removeItem(key); return; } catch (e) { return; }
    }
    const countStr = await SecureStore.getItemAsync(countKey(key));
    const count = countStr ? parseInt(countStr, 10) : 0;
    await Promise.all(
      Array.from({ length: count }, (_, i) => SecureStore.deleteItemAsync(`${key}_${i}`))
    );
    await SecureStore.deleteItemAsync(countKey(key));
  },
};

export const supabase = createClient(
  supabaseConfigured ? SUPABASE_URL : 'https://configuration-required.invalid',
  supabaseConfigured ? SUPABASE_ANON_KEY : 'configuration-required',
  {
    auth: {
      storage: SecureStoreAdapter,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false, // handled once by AppNavigator
      flowType: 'pkce',
    },
  }
);

export default supabase;
