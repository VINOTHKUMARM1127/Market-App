import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import supabase, { liveChannel } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

const size = 20;
export default function NotificationBell({ userId }) {
  const { isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const button = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(null);
  const [page, setPage] = useState(0);
  const [items, setItems] = useState([]);
  const [version, update] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [position, setPosition] = useState({});
  function refresh() { update(x => x + 1); }

  useEffect(() => {
    if (!userId) return;
    const channel = liveChannel('inbox-' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + userId }, refresh)
      .subscribe();
    const timer = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      supabase.removeChannel(channel);
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    setLoading(true);
    setFailed(false);
    const inbox = () => supabase.from('notifications');
    Promise.all([
      inbox().select('id', { head: true, count: 'exact' }).eq('user_id', userId).eq('is_read', false),
      open && inbox().select('id,title,body,created_at,is_read,metadata').eq('user_id', userId)
        .order('created_at', { ascending: false }).order('id').range(page * size, page * size + size),
    ]).then(([badge, list]) => {
      if (!active) return;
      setCount(badge.error ? null : badge.count);
      setItems(list?.data ?? []);
      setFailed(!!(badge.error || list?.error));
    }).catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId, open, page, version]);

  useEffect(() => {
    if (!open) return;
    function anchor() {
      const rect = button.current.getBoundingClientRect();
      setPosition({ top: rect.bottom + 6, right: Math.max(8, Math.min(innerWidth - 368, innerWidth - rect.right)) });
    }
    function outside(e) {
      if (!button.current?.contains(e.target) && !panel.current?.contains(e.target)) setOpen(false);
    }
    function escape(e) { if (e.key === 'Escape') { setOpen(false); button.current.focus(); } }
    anchor();
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', anchor);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', anchor);
    };
  }, [open]);

  async function mark(item) {
    if (!item?.is_read) {
      const query = supabase.from('notifications').update({ is_read: true })
        .eq('user_id', userId).eq('is_read', false);
      const { error } = await (item ? query.eq('id', item.id) : query);
      if (error) { setFailed(true); return; }
      refresh();
    }
    const meta = item?.metadata;
    const order = meta?.order_id;
    const route = isSuperAdmin && typeof order === 'string' && /^[a-f0-9-]{36}$/i.test(order)
      ? '/orders/' + order : meta?.service_request_id ? '/orders/service-requests' : null;
    if (route) { setOpen(false); navigate(route); }
  }

  return <>
    <button type="button" ref={button} aria-label="Notifications" aria-expanded={open}
      className="relative p-2 rounded-xl hover:bg-slate-100 text-slate-600"
      onClick={() => { setPage(0); setOpen(value => !value); }}>
      <Bell size={21} />
      {(count > 0 || failed) && <span className="absolute -top-1 -right-1 rounded-full bg-red-600 text-white px-1 text-xs">{count || '!'}</span>}
    </button>
    {open && createPortal(<aside ref={panel} aria-label="Notification inbox" style={position}
      className="fixed z-[1000] w-[min(360px,calc(100vw-16px))] max-h-[70vh] overflow-auto rounded-xl shadow-xl border bg-white p-3 text-sm">
      <div className="flex justify-between"><strong>Notifications</strong>
        <button disabled={!count || loading} onClick={() => mark()} className="text-brand-600 disabled:opacity-50">Mark all as read</button>
      </div>
      {failed ? <p role="alert">Could not update notifications. <button onClick={refresh}>Retry</button></p>
        : loading ? <p>Loading…</p> : items.length === 0 ? <p>No notifications</p>
        : items.slice(0, size).map(item => <button key={item.id} onClick={() => mark(item)}
          className={'block w-full text-left p-3 border-b break-words ' + (item.is_read ? '' : 'bg-blue-50')}>
          <strong>{item.title}</strong><p>{item.body}</p>
          <small>{new Date(item.created_at).toLocaleString()}{!item.is_read && ' · Mark as read'}</small>
        </button>)}
      <div className="flex justify-between py-2">
        {page > 0 && <button onClick={() => setPage(page - 1)}>Newer</button>}
        {items.length > size && <button onClick={() => setPage(page + 1)}>Older</button>}
      </div>
    </aside>, document.body)}
  </>;
}
