import { createContext, useContext, useEffect, useState } from 'react';
import supabase from '../lib/supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);

  // Fetch user profile (role, name, etc.) from public.users
  async function fetchProfile(userId) {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', userId)
      .single();

    if (error) {
      console.error('Failed to fetch profile:', error);
      return null;
    }
    return data;
  }

  useEffect(() => {
    let revision = 0;
    let timer;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      const current = ++revision;
      clearTimeout(timer);
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (!nextSession?.user) {
        setProfile(null);
        setRole(null);
        setLoading(false);
        return;
      }
      // Start the profile request after Supabase releases the auth callback.
      timer = setTimeout(async () => {
        const nextProfile = await fetchProfile(nextSession.user.id);
        if (current !== revision) return;
        setProfile(nextProfile);
        setRole(nextProfile?.role ?? null);
        setLoading(false);
      }, 0);
    });
    return () => {
      revision += 1;
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);

  // Sign in with email/password
  async function signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) throw error;

    // Fetch profile to check role
    const p = await fetchProfile(data.user.id);
    if (!p || (p.role !== 'super_admin' && p.role !== 'telecalling')) {
      await supabase.auth.signOut();
      throw new Error('Access denied. Only admin and telecalling staff can access this panel.');
    }

    setProfile(p);
    setRole(p.role);
    return data;
  }

  // Sign out
  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
    setRole(null);
  }

  const value = {
    session,
    user,
    profile,
    role,
    loading,
    signIn,
    signOut,
    isSuperAdmin: role === 'super_admin',
    isTelecalling: role === 'telecalling',
    isAuthenticated: Boolean(session && (role === 'super_admin' || role === 'telecalling')),
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;

