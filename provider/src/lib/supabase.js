// Supabase client — same project as admin and customer apps
// Uses the SAME URL and anon key; no second project.
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
export const supabaseConfigured = /^https?:\/\//.test(SUPABASE_URL || '') && Boolean(SUPABASE_ANON_KEY);

export const supabase = createClient(
  supabaseConfigured ? SUPABASE_URL : 'https://configuration-required.invalid',
  supabaseConfigured ? SUPABASE_ANON_KEY : 'configuration-required',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false, // not needed in React Native
      flowType: 'pkce',
    },
  }
);

export default supabase;
