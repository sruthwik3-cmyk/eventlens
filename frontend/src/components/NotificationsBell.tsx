import React, { useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { api } from '../services/api';

interface NotifItem {
  id: string;
  title: string;
  message: string;
  level: string;
  is_read: boolean;
  created_at: string;
}

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotifItem[]>([]);

  const load = () => {
    api.get<NotifItem[]>('/auth/notifications').then((r) => setItems(r.data)).catch(() => {});
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, []);

  const unread = items.filter((i) => !i.is_read).length;

  const markRead = async (id: string) => {
    await api.patch(`/auth/notifications/${id}/read`).catch(() => {});
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, is_read: true } : i)));
  };

  return (
    <div className="relative">
      <button
        onClick={() => {
          setOpen(!open);
          if (!open) load();
        }}
        className="relative p-2 rounded-xl border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
        title="Notifications"
        aria-label="Notifications"
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-brand-600 text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 w-80 max-w-[90vw] z-50 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <span className="text-xs font-semibold">Notifications</span>
              <span className="text-[11px] text-slate-500">{unread} unread</span>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800/70">
              {items.length === 0 ? (
                <p className="p-4 text-xs text-center text-slate-500">No notifications yet.</p>
              ) : (
                items.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3.5 text-xs flex items-start justify-between gap-2 ${
                      n.is_read ? 'opacity-65' : 'bg-brand-500/5'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                      <p className="text-slate-600 dark:text-zinc-400 leading-snug">{n.message}</p>
                      <p className="text-[10px] text-slate-400">{new Date(n.created_at).toLocaleString()}</p>
                    </div>
                    {!n.is_read && (
                      <button
                        onClick={() => markRead(n.id)}
                        className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-zinc-800 text-brand-500 shrink-0"
                        title="Mark read"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
