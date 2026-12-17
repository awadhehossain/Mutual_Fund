import { useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell, Segmented } from '../../../components/Motion';
import { formatDateTime } from '../../../components/ui';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import { CATEGORY_LABEL, useOpenNotification } from '../components/NotificationBell';
import * as api from '../servicesApi';

export default function NotificationsPage() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const params = { unread: filter === 'unread' ? 1 : undefined, page, limit: 20 };
  const q = useQuery({ queryKey: ['notifications', params], queryFn: ({ signal }) => api.getNotifications(params, { signal }), placeholderData: keepPreviousData });
  const openOne = useOpenNotification();
  const unread = q.data?.meta.unread || 0;
  return (
    <PageShell className="wrap max-w-3xl pb-28 pt-8 sm:pt-12">
      <div className="flex flex-wrap items-end gap-4">
        <h1 className="mr-auto text-4xl sm:text-5xl">Notifications</h1>
        {unread > 0 && (
          <button
            type="button"
            className="btn btn-line btn-sm"
            onClick={async () => {
              await api.markAllRead();
              qc.invalidateQueries({ queryKey: ['notifications'] });
              qc.invalidateQueries({ queryKey: ['notif-count'] });
            }}
          >
            Mark all as read
          </button>
        )}
      </div>
      <div className="mt-6">
        <Segmented
          ariaLabel="Show"
          layoutId="notif-filter"
          value={filter}
          onChange={(v) => {
            setFilter(v);
            setPage(1);
          }}
          options={[
            { value: 'all', label: 'All' },
            { value: 'unread', label: `Unread ${unread}` },
          ]}
        />
      </div>
      <div className="mt-6">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Notifications could not be loaded" />
        ) : q.isLoading ? (
          <SkeletonBlock className="h-64" />
        ) : q.data.data.length === 0 ? (
          <p className="cert p-8 text-center text-muted">{filter === 'unread' ? 'You are all caught up.' : 'Nothing yet. Updates on your requests, campaigns, consultations and complaints appear here.'}</p>
        ) : (
          <ul className="cert divide-y divide-line/70">
            {q.data.data.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => openOne(n)} className="flex w-full gap-4 px-5 py-4 text-left transition-colors hover:bg-paper-2/60">
                  <span aria-hidden="true" className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${n.read ? 'border border-line' : 'bg-brass'}`} />
                  <span className="min-w-0 flex-1">
                    <span className={`block ${n.read ? '' : 'font-semibold'}`}>{n.title}</span>
                    {n.body && <span className="mt-0.5 block text-sm text-ink/75">{n.body}</span>}
                    <span className="mt-1 block text-xs text-muted">
                      {CATEGORY_LABEL[n.category]}, {formatDateTime(n.createdAt)}
                      {!n.read && <span className="sr-only"> (unread)</span>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {q.data && q.data.meta.totalPages > 1 && (
          <nav aria-label="Pages" className="mt-6 flex items-center justify-center gap-3">
            <button type="button" className="btn btn-line btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </button>
            <span className="num text-sm text-muted">
              Page {page} of {q.data.meta.totalPages}
            </span>
            <button type="button" className="btn btn-line btn-sm" disabled={page >= q.data.meta.totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </button>
          </nav>
        )}
      </div>
    </PageShell>
  );
}
