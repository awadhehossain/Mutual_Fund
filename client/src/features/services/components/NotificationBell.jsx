import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { EASE } from '../../../components/Motion';
import { formatDateTime } from '../../../components/ui';
import * as api from '../servicesApi';

export const CATEGORY_LABEL = {
  REQUEST: 'Request',
  CONTRIBUTION: 'Contribution',
  CAMPAIGN: 'Campaign',
  CAMPAIGN_UPDATE: 'Campaign update',
  NAV: 'NAV',
  FUND_REVIEW: 'Fund review',
  CONSULTATION: 'Consultation',
  COMPLAINT: 'Complaint',
  SYSTEM: 'FundBridge',
};

/** Unread count, refreshed every minute and when the window comes back into focus. */
export function useUnreadCount() {
  return useQuery({ queryKey: ['notif-count'], queryFn: ({ signal }) => api.getUnreadCount({ signal }), refetchInterval: 60_000, refetchOnWindowFocus: true });
}

export function useOpenNotification() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return async (n) => {
    if (!n.read) {
      try {
        await api.markRead(n.id);
      } catch {
        /* still follow the link */
      }
      qc.invalidateQueries({ queryKey: ['notif-count'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    }
    if (n.link) navigate(n.link);
  };
}

const BellIcon = () => (
  <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden="true">
    <path d="M10 2.5a5 5 0 0 0-5 5v3.2l-1.4 2.6h12.8L15 10.7V7.5a5 5 0 0 0-5-5Z M8 15.8a2 2 0 0 0 4 0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { pathname } = useLocation();
  const qc = useQueryClient();
  const count = useUnreadCount();
  const unread = count.data?.unread || 0;
  const list = useQuery({ queryKey: ['notifications', 'latest'], queryFn: ({ signal }) => api.getNotifications({ limit: 8 }, { signal }), enabled: open });
  const openOne = useOpenNotification();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative hidden sm:block">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
        className="relative grid h-10 w-10 place-items-center rounded-full text-mint transition-colors hover:bg-white/10 hover:text-white"
      >
        <BellIcon />
        {unread > 0 && (
          <span className="num absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-brass px-1 text-[11px] font-bold text-ink" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
        <span className="sr-only">Notifications{unread ? `, ${unread} unread` : ''}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18, ease: EASE }}
            className="cert absolute right-0 top-12 z-50 w-[22rem] origin-top-right p-2 text-ink shadow-[0_18px_40px_-16px_rgb(12_58_47/0.6)]"
          >
            <div className="flex items-center justify-between border-b border-line px-3 pb-2 pt-1">
              <p className="font-semibold">Notifications</p>
              {unread > 0 && (
                <button
                  type="button"
                  className="text-xs font-semibold text-note hover:underline"
                  onClick={async () => {
                    await api.markAllRead();
                    qc.invalidateQueries({ queryKey: ['notif-count'] });
                    qc.invalidateQueries({ queryKey: ['notifications'] });
                  }}
                >
                  Mark all as read
                </button>
              )}
            </div>
            <ul className="max-h-96 overflow-y-auto py-1">
              {list.isLoading && <li className="px-3 py-4 text-sm text-muted">Loading…</li>}
              {list.data && list.data.data.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Nothing yet. Updates on your requests, campaigns and consultations appear here.</li>}
              {list.data?.data.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => openOne(n)} className="flex w-full gap-3 rounded-md px-3 py-2.5 text-left transition-colors hover:bg-paper-2">
                    <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-brass'}`} />
                    <span className="min-w-0">
                      <span className={`block text-sm ${n.read ? 'text-ink/80' : 'font-semibold'}`}>{n.title}</span>
                      {n.body && <span className="line-clamp-2 block text-xs text-muted">{n.body}</span>}
                      <span className="mt-0.5 block text-[11px] text-muted">
                        {CATEGORY_LABEL[n.category]}, {formatDateTime(n.createdAt)}
                        {!n.read && <span className="sr-only"> (unread)</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <Link to="/notifications" className="block border-t border-line px-3 pb-1 pt-2 text-center text-sm font-semibold text-note hover:underline">
              See all notifications
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
