import { useState } from 'react';
import { Bell } from 'lucide-react';
import supabase from '../../lib/supabase';

export default function NotificationBell({ userId }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState([]);
  const [message, setMessage] = useState('');

  async function toggle() {
    setOpen(!open);
    if (open) return;
    setLoading(true);
    setMessage('');
    const { data, error } = await supabase.from('notifications')
      .select('id, title, body, is_read, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) setMessage('Could not load notifications. Close and reopen to retry.');
    else setItems(data || []);
    setLoading(false);
  }

  async function markRead(item) {
    if (item.is_read) return;
    const { error } = await supabase.from('notifications')
      .update({ is_read: true }).eq('id', item.id).eq('user_id', userId);
    if (error) setMessage('Could not mark this notification as read.');
    else setItems(current => current.map(entry => entry.id === item.id ? { ...entry, is_read: true } : entry));
  }

  return (
    <div className="relative" onKeyDown={event => {
      if (event.key === 'Escape') {
        setOpen(false);
        event.currentTarget.querySelector('button')?.focus();
      }
    }}>
      <button type="button" aria-label="Notifications" aria-expanded={open} aria-controls="admin-notifications"
        onClick={toggle} disabled={!userId}
        className="relative w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100">
        <Bell size={18} aria-hidden="true" />
        {items.some(item => !item.is_read) && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-brand-500 rounded-full" />
        )}
      </button>
      {open && (
        <section id="admin-notifications" aria-label="Notifications" className="absolute right-0 top-full z-30 mt-2 w-72 max-w-[calc(100vw-3rem)] max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          <h2 className="p-3 text-sm font-semibold">Notifications</h2>
          {loading && <p role="status" className="p-3 text-sm text-slate-500">Loading notifications…</p>}
          {message && <p role="alert" className="p-3 text-sm text-red-700">{message}</p>}
          {!loading && !message && !items.length && <p className="p-3 text-sm text-slate-500">No notifications</p>}
          {!loading && items.map(item => (
            <button type="button" key={item.id} onClick={() => markRead(item)}
              className={`block w-full border-t border-slate-100 p-3 text-left text-sm ${item.is_read ? '' : 'bg-brand-500/5'}`}>
              <span className={`block ${item.is_read ? '' : 'font-semibold'}`}>{item.title}</span>
              {item.body && <span className="mt-1 block text-slate-600">{item.body}</span>}
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
