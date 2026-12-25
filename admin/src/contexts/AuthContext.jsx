import { createContext, useContext, useEffect, useState } from 'react';
import supabase from '../lib/supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined);
  const [access, setAccess] = useState(null);
  const [attempt, retry] = useState(0);
  const id = session?.user.id;

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      if (!next) setAccess(null);
      setSession(next);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 15000);
    async function restore() {
      try {
        const { data, error, status } = await supabase.from('users').select('id,name,email,role,avatar')
          .eq('id', id).abortSignal(controller.signal).maybeSingle();
        if (!active) return;
        if (status === 401) {
          await supabase.auth.signOut({ scope: 'local' });
          if (active) setSession(null);
          return;
        }
        if (error && status !== 403) throw error;
        const allowed = !error && data?.id === id && ['super_admin','telecalling'].includes(data.role);
        setAccess({ id, profile: allowed ? data : null, denied: !allowed });
      } catch {
        if (active) setAccess({ id, failed: true });
      } finally { clearTimeout(timeout); }
    }
    restore();
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [id, attempt]);

  async function signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) await supabase.auth.signOut({ scope: 'local' });
  }

  const current = id && access?.id === id ? access : null;
  const authLoading = session === undefined;
  const profileLoading = !!id && !current;
  const profile = current?.profile;
  const role = profile?.role;
  const value = {
    session, user: session?.user, profile, role, signIn, signOut, authLoading, profileLoading,
    loading: authLoading || profileLoading, isAuthenticated: !!profile,
    isSuperAdmin: role === 'super_admin', isTelecalling: role === 'telecalling',
  };
  if (current?.failed || current?.denied) return (
    <main role="alert" className="max-w-lg mx-auto mt-20 space-y-4 glass-card p-6">
      <p>{current.denied ? 'Access denied. An admin or telecalling account is required.' : 'Could not load account permissions. Check your connection.'}</p>
      {current.failed && <button className="btn-primary" onClick={() => { setAccess(null); retry(n => n + 1); }}>Retry</button>}
      <button className="btn-secondary" onClick={signOut}>Sign out</button>
    </main>
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}

export default AuthContext;
