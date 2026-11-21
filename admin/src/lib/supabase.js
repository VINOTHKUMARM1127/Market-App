import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigured = /^https?:\/\//.test(supabaseUrl || '') && Boolean(supabaseAnonKey);

export const supabase = createClient(
  supabaseConfigured ? supabaseUrl : 'https://configuration-required.invalid',
  supabaseConfigured ? supabaseAnonKey : 'configuration-required',
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  }
);

export default supabase;
