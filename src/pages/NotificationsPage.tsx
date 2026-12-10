import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck } from 'lucide-react';
import { apiRequest } from '../services/apiClient.ts';
import { AppNotification } from '../types/domain.ts';

export function NotificationsPage() {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ notifications: AppNotification[] }>('/notifications');
      setNotifications(res.notifications);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllRead = async () => {
    await apiRequest('/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const getTargetLink = (n: AppNotification): string => {
    if (n.recoveryRoomId) return `/app/recovery-rooms/${n.recoveryRoomId}`;
    if (n.type === 'POTENTIAL_MATCH' && n.relatedId) return `/app/investigations/${n.relatedId}`;
    if (n.type === 'VERIFICATION_REQUEST' || n.type === 'ADMIN_REVIEW' || n.type === 'VERIFICATION_RESULT') {
      return n.relatedId ? `/app/verifications?session=${n.relatedId}` : '/app/verifications';
    }
    return '/app/recoveries';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">Notifications</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Real-time match alerts, Recovery Hub updates, verification tasks, and handover confirmations.
          </p>
        </div>
        {notifications.some((n) => !n.read) && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs font-medium text-[#0F172A]"
          >
            <CheckCheck className="w-4 h-4" aria-hidden="true" />
            <span>Mark All Read</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="h-40 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : notifications.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-[#64748B] shadow-xs">
          You have no notifications yet.
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <article
              key={n.id}
              className={`p-5 rounded-xl border transition-colors shadow-xs ${
                n.read ? 'bg-white border-slate-200' : 'bg-indigo-50/40 border-indigo-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[#64748B]">
                    {n.type.replace(/_/g, ' ')} ·{' '}
                    <span className="font-mono-tabular">{new Date(n.createdAt).toLocaleString()}</span>
                  </p>
                  <h2 className="font-display text-base font-semibold text-[#0F172A] mt-1">
                    {n.title}
                  </h2>
                  <p className="text-sm text-[#64748B] mt-1">{n.message}</p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <Link
                    to={getTargetLink(n)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-xs font-semibold text-white"
                  >
                    Open
                  </Link>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => markRead(n.id)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-[#64748B] hover:text-[#0F172A]"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
