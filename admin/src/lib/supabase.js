import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || supabaseUrl === 'your_supabase_url_here') {
  console.warn(
    '⚠️ Supabase URL not configured. Set VITE_SUPABASE_URL in .env'
  );
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-key',
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  }
);

export default supabase;

// Supabase reuses a topic until asynchronous removal finishes. Give each effect its own channel.
let channelId = 0;
export function liveChannel(topic) {
  return supabase.channel(`${topic}-${Date.now()}-${++channelId}`);
}
