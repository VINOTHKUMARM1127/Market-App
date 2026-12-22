import { useState } from 'react';
import supabase from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

export default function StaffSetup() {
  const { role, user } = useAuth();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: event.target.elements.password.value });
      if (error) throw error;
      window.location.replace('/');
    } catch {
      setMessage('Could not update your password. Request a fresh setup email or choose a stronger password.');
    } finally { setBusy(false); }
  }
  if (role !== 'telecalling') return <p role="alert">Open the latest setup link for your staff account.</p>;
  return <form onSubmit={save} className="glass-card mx-auto mt-16 max-w-md p-6 space-y-4">
    <h1 className="text-xl font-bold">Set your staff password</h1>
    <p>{user?.email}</p>
    <label className="input-label">New password
      <input name="password" type="password" autoComplete="new-password" className="input" minLength={12} required />
    </label>
    {message && <p role="alert">{message}</p>}
    <button className="btn-primary" disabled={busy}>Set password</button>
  </form>;
}
