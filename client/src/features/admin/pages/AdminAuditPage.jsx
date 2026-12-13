import { Fragment, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { EASE, PageShell } from '../../../components/Motion';
import { Alert, SkeletonRows, Spinner, StatusBadge, formatDateTime } from '../../../components/ui';
import { ErrorState } from '../../funds/components/Bits';
import * as adminApi from '../adminApi';
import AdminNav from '../components/AdminNav';

export const ACTION_LABEL = {
  LOGIN_LOCKED: 'Account locked after failed sign-ins',
  USER_UNLOCKED: 'Account unlocked',
  USER_ROLES_CHANGED: 'Roles changed',
  USER_DISABLED: 'Account disabled',
  USER_ENABLED: 'Account enabled',
  PASSWORD_RESET_REQUESTED: 'Password reset requested',
  PASSWORD_RESET: 'Password reset',
  PASSWORD_CHANGED: 'Password changed',
  REFRESH_TOKEN_REUSED: 'Old session token reused (sessions ended)',
  AUDIT_LOG_EXPORTED: 'Audit log exported',
};

/** Before and after values side by side, when the entry has them. */
function Details({ entry }) {
  const m = entry.metadata || {};
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const keys = m.before && m.after ? [...new Set([...Object.keys(m.before), ...Object.keys(m.after)])].filter((k) => !same(m.before[k], m.after[k])) : [];
  const show = (v) => (Array.isArray(v) ? v.join(', ') || '(none)' : v === null || v === undefined ? '(none)' : String(v));
  const rest = Object.fromEntries(Object.entries(m).filter(([k]) => !['before', 'after'].includes(k)));
  return (
    <div className="grid gap-4 p-4 text-sm md:grid-cols-2">
      {keys.length > 0 && (
        <table className="w-full">
          <caption className="mb-2 text-left font-semibold">Change</caption>
          <thead className="text-xs text-muted">
            <tr>
              <th scope="col" className="py-1 text-left font-semibold">Field</th>
              <th scope="col" className="py-1 text-left font-semibold">Before</th>
              <th scope="col" className="py-1 text-left font-semibold">After</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k} className="border-t border-line/60">
                <th scope="row" className="py-1.5 pr-3 text-left font-normal text-muted">{k}</th>
                <td className="py-1.5 pr-3 text-loss line-through decoration-loss/40">{show(m.before[k])}</td>
                <td className="py-1.5 font-semibold text-gain">{show(m.after[k])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <dl className="space-y-1">
        <div className="flex gap-2">
          <dt className="text-muted">Entry</dt>
          <dd className="num">#{entry.id}</dd>
        </div>
        {entry.ip && (
          <div className="flex gap-2">
            <dt className="text-muted">IP address</dt>
            <dd>{entry.ip}</dd>
          </div>
        )}
        {entry.actorRole && (
          <div className="flex gap-2">
            <dt className="text-muted">Actor roles</dt>
            <dd>{entry.actorRole}</dd>
          </div>
        )}
        {Object.keys(rest).length > 0 && (
          <div>
            <dt className="text-muted">Details</dt>
            <dd>
              <pre className="mt-1 overflow-x-auto rounded-md bg-paper-2 p-2 text-xs">{JSON.stringify(rest, null, 2)}</pre>
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

export default function AdminAuditPage() {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const f = Object.fromEntries(['action', 'actor', 'outcome', 'from', 'to'].map((k) => [k, params.get(k) || '']));
  const page = Number(params.get('page')) || 1;

  const update = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  const query = { ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page, limit: 25 };
  const audit = useQuery({ queryKey: ['admin-audit', query], queryFn: ({ signal }) => adminApi.listAudit(query, { signal }), placeholderData: keepPreviousData });
  const meta = audit.data?.meta;

  const onExport = async () => {
    setExporting(true);
    setExportError('');
    try {
      await adminApi.exportAudit({ ...query, page: undefined, limit: undefined });
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <PageShell className="wrap pb-24 pt-8 sm:pt-12">
      <AdminNav />
      <div className="flex flex-wrap items-end gap-4">
        <div className="mr-auto">
          <h1 className="text-4xl sm:text-5xl">Audit log</h1>
          <p className="mt-3 max-w-2xl text-ink/75">
            Every privileged action, who did it and when. Entries can only be added; the database refuses changes and deletions.
          </p>
        </div>
        <button type="button" className="btn btn-line" onClick={onExport} disabled={exporting}>
          {exporting && <Spinner />} Export as CSV
        </button>
      </div>
      {exportError && <Alert className="mt-4">{exportError}</Alert>}

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="flex flex-col lg:col-span-2">
          <span className="text-sm font-semibold">Action</span>
          <select className="field mt-1.5" value={f.action} onChange={(e) => update({ action: e.target.value })}>
            <option value="">All actions</option>
            {(meta?.actions ?? []).map((a) => (
              <option key={a} value={a}>
                {ACTION_LABEL[a] || a}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col">
          <span className="text-sm font-semibold">Done by (email)</span>
          <input type="search" className="field mt-1.5" defaultValue={f.actor} onBlur={(e) => update({ actor: e.target.value.trim() })} onKeyDown={(e) => e.key === 'Enter' && update({ actor: e.currentTarget.value.trim() })} />
        </label>
        <label className="flex flex-col">
          <span className="text-sm font-semibold">From</span>
          <input type="date" className="field mt-1.5" value={f.from} onChange={(e) => update({ from: e.target.value })} />
        </label>
        <label className="flex flex-col">
          <span className="text-sm font-semibold">To</span>
          <input type="date" className="field mt-1.5" value={f.to} onChange={(e) => update({ to: e.target.value })} />
        </label>
      </div>

      <div className="mt-6">
        {audit.isError ? (
          <ErrorState error={audit.error} onRetry={() => audit.refetch()} title="The audit log could not be loaded" />
        ) : (
          <div className="cert overflow-x-auto">
            <table className="w-full min-w-[52rem] text-sm">
              <caption className="sr-only">Audit log entries, newest first</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">When (Bangladesh time)</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Action</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Done by</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Target</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Outcome</th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Details</span>
                  </th>
                </tr>
              </thead>
              <tbody className={audit.isFetching ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
                {audit.isLoading ? (
                  <SkeletonRows cols={6} />
                ) : audit.data.data.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-muted">
                      No entries match these filters.
                    </td>
                  </tr>
                ) : (
                  audit.data.data.map((e) => (
                    <Fragment key={e.id}>
                      <tr className="border-b border-line/70">
                        <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(e.occurredAt)}</td>
                        <td className="px-3 py-3 font-semibold">{ACTION_LABEL[e.action] || e.action}</td>
                        <td className="px-3 py-3 text-muted">{e.actorEmail || 'System or visitor'}</td>
                        <td className="px-3 py-3 text-muted">
                          {e.targetType ? `${e.targetType.toLowerCase().replace('_', ' ')} ${e.targetId ?? ''}` : '–'}
                          {e.metadata?.email && e.metadata.email !== e.actorEmail && <span className="block text-xs">{e.metadata.email}</span>}
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge status={e.outcome} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button type="button" className="btn btn-line btn-sm" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)}>
                            {open === e.id ? 'Hide' : 'Details'}
                          </button>
                        </td>
                      </tr>
                      <AnimatePresence initial={false}>
                        {open === e.id && (
                          <tr className="border-b border-line/70 bg-paper-2/40">
                            <td colSpan={6} className="p-0">
                              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
                                <Details entry={e} />
                              </motion.div>
                            </td>
                          </tr>
                        )}
                      </AnimatePresence>
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
        {meta && meta.totalPages > 1 && (
          <nav aria-label="Pages" className="mt-6 flex items-center justify-center gap-3">
            <button type="button" className="btn btn-line btn-sm" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>
              Previous
            </button>
            <span className="num text-sm text-muted">
              Page {page} of {meta.totalPages}
            </span>
            <button type="button" className="btn btn-line btn-sm" disabled={page >= meta.totalPages} onClick={() => update({ page: String(page + 1) })}>
              Next
            </button>
          </nav>
        )}
        {meta && <p className="mt-3 text-sm text-muted">{meta.total} entries</p>}
      </div>
    </PageShell>
  );
}
