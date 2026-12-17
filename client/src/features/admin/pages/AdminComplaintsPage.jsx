import { useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { PageShell, Segmented } from '../../../components/Motion';
import { SkeletonRows, StatusBadge, formatDateTime } from '../../../components/ui';
import { ErrorState } from '../../funds/components/Bits';
import { CATEGORY_TEXT } from '../../services/pages/ComplaintsPage';
import * as api from '../../services/servicesApi';
import AdminNav from '../components/AdminNav';

const STATUSES = [
  ['', 'All'],
  ['OPEN', 'Open'],
  ['IN_PROGRESS', 'In progress'],
  ['RESOLVED', 'Resolved'],
  ['WITHDRAWN', 'Withdrawn'],
];

export default function AdminComplaintsPage() {
  const [status, setStatus] = useState('');
  const [assigned, setAssigned] = useState('any');
  const params = { status: status || undefined, assigned: assigned === 'any' ? undefined : assigned };
  const q = useQuery({ queryKey: ['admin-complaints', params], queryFn: ({ signal }) => api.adminComplaints(params, { signal }), placeholderData: keepPreviousData });
  const counts = q.data?.meta.counts || {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <AdminNav />
      <h1 className="text-4xl sm:text-5xl">Complaints</h1>
      <p className="mt-3 max-w-2xl text-ink/75">Take a complaint to handle it, reply to the person who filed it, and resolve it with a written answer. Assignments and resolutions are in the audit log.</p>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Segmented ariaLabel="Status" layoutId="admin-complaint-status" value={status} onChange={setStatus} options={STATUSES.map(([v, l]) => ({ value: v, label: `${l} ${v ? counts[v] || 0 : total}` }))} />
        <Segmented
          ariaLabel="Assigned to"
          layoutId="admin-complaint-assigned"
          value={assigned}
          onChange={setAssigned}
          options={[
            { value: 'any', label: 'Anyone' },
            { value: 'me', label: 'Me' },
            { value: 'unassigned', label: 'Nobody yet' },
          ]}
        />
      </div>
      <div className="mt-5">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Complaints could not be loaded" />
        ) : (
          <div className="cert overflow-x-auto">
            <table className="w-full min-w-[52rem] text-sm">
              <caption className="sr-only">Complaints</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Complaint</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Filed by</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Handled by</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Filed</th>
                </tr>
              </thead>
              <tbody>
                {q.isLoading ? (
                  <SkeletonRows cols={5} rows={4} />
                ) : q.data.data.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted">
                      No complaints here.
                    </td>
                  </tr>
                ) : (
                  q.data.data.map((c) => (
                    <tr key={c.id} className="border-b border-line/70 last:border-0">
                      <td className="px-4 py-3">
                        <Link to={`/admin/complaints/${c.id}`} className="link font-semibold">
                          {c.subject}
                        </Link>
                        <span className="num block text-xs text-muted">
                          {c.reference}, {CATEGORY_TEXT[c.category]}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {c.userName}
                        <span className="block text-xs text-muted">{c.userEmail}</span>
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="px-3 py-3">{c.assigneeName || <span className="text-muted">Nobody yet</span>}</td>
                      <td className="px-4 py-3 text-muted">{formatDateTime(c.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageShell>
  );
}
