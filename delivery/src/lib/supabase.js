// Supabase client — same project as admin and customer apps
// Uses the SAME URL and anon key; no second project.
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://tgsatlsjbxdvcgadaqgh.supabase.co';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRnc2F0bHNqYnhkdmNnYWRhcWdoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3NjIyMzksImV4cCI6MjEwMTMzODIzOX0.YF_yyvPJk2Kjq4eMBF_dkkeA3F2d3XQqmEh9WvTS7dU';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false, // not needed in React Native
    flowType: 'pkce',
  },
});

export default supabase;
