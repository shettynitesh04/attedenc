import React, { useEffect, useState } from 'react';
import { CheckCheck, Megaphone } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { NotificationItem } from '../types/index.ts';

export function NotificationsPage({ onCountChange }: { onCountChange: (unread: number) => void }) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const canAnnounce = user?.roleSlug === 'super_admin' || user?.roleSlug === 'dept_admin';

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');

  const load = async () => {
    try {
      const res = await apiClient.get<{ notifications: NotificationItem[] }>('/notifications');
      setItems(res.notifications);
      onCountChange(res.notifications.filter((n) => n.is_read === 0).length);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load notifications.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: number) => {
    await apiClient.patch(`/notifications/${id}/read`, {});
    load();
  };

  const markAllRead = async () => {
    await apiClient.post('/notifications/read-all', {});
    addToast('success', 'All notifications marked as read.');
    load();
  };

  const sendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/notifications/announce', { title, message });
      addToast('success', 'System announcement published.');
      setTitle('');
      setMessage('');
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to send announcement.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Notification Center</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Attendance shortage alerts, published results, test assignments, failed checks &amp; announcements
          </p>
        </div>
        <button
          onClick={markAllRead}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
        >
          <CheckCheck className="w-3.5 h-3.5" />
          <span>Mark All Read</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className={`${canAnnounce ? 'lg:col-span-8' : 'lg:col-span-12'} rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800`}>
          {items.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No notifications yet.</div>
          ) : (
            items.map((n) => (
              <div key={n.id} className={`p-4 flex items-start justify-between gap-4 text-xs ${n.is_read === 0 ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''}`}>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">{n.category}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-[11px] text-slate-500">{n.created_at}</span>
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-1">{n.title}</div>
                  <div className="text-slate-600 dark:text-slate-400 mt-0.5">{n.message}</div>
                </div>
                {n.is_read === 0 && (
                  <button
                    onClick={() => markRead(n.id)}
                    className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {canAnnounce && (
          <form onSubmit={sendAnnouncement} className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs h-fit">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Megaphone className="w-4 h-4 text-blue-600" />
              <span>Broadcast Announcement</span>
            </h2>
            <input required placeholder="Announcement Title" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <textarea required rows={4} placeholder="Message for all institutional roles..." value={message} onChange={(e) => setMessage(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <button type="submit" className="w-full py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">
              Publish Announcement
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
