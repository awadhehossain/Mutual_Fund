import { useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell, Segmented } from '../../../components/Motion';
import { Alert, Dialog, SkeletonRows, Spinner, StatusBadge, TextArea, formatDateTime } from '../../../components/ui';
import { formatDate, formatMoney, formatNav } from '../../../lib/format';
import { ErrorState } from '../../funds/components/Bits';
import { RequestOutcome } from '../../portfolio/pages/RequestsPage';
import * as api from '../../portfolio/portfolioApi';
import AdminNav from '../components/AdminNav';

const FILTERS = [
  ['PENDING_REVIEW', 'Waiting'],
  ['APPROVED', 'Approved'],
  ['REJECTED', 'Rejected'],
  ['CANCELLED', 'Cancelled'],
  ['', 'All'],
];
const units = (u) => (u ? Number(u).toLocaleString('en-US', { minimumFractionDigits: 6 }) : '–');

function ReviewDialog({ action, onClose, onDone }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!action) return null;
  const { r, approve } = action;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (approve) await api.approveRequest(r.kind, r.id, note.trim() || undefined);
      else await api.rejectRequest(r.kind, r.id, note.trim());
      onDone(`${r.investorName}'s ${r.kind === 'INVESTMENT' ? 'investment' : 'withdrawal'} request ${approve ? 'approved' : 'rejected'}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={() => !busy && onClose()} title={approve ? 'Approve this request?' : 'Reject this request?'}>
      <form onSubmit={submit} noValidate>
        <p>
          <strong>{r.investorName}</strong>: {r.kind === 'INVESTMENT' ? `invest ${formatMoney(r.amountBdt)}` : `withdraw ${units(r.units)} units`} in <strong>{r.fundName}</strong>
        </p>
        {approve &&
          (r.preview ? (
            <p className="num mt-3 rounded-lg bg-paper-2/70 p-3 text-sm">
              {r.kind === 'INVESTMENT' ? `${units(r.preview.units)} units` : formatMoney(r.preview.amountBdt)} at NAV Tk {formatNav(r.preview.navValue, 4)} of {formatDate(r.preview.navDate)}, the latest published NAV on or before
              the request date ({formatDate(r.requestDate)}). The holding, the history line and the audit entry are written together.
            </p>
          ) : (
            <Alert tone="error" className="mt-3">
              There is no published NAV on or before the request date, so this request cannot be valued. Reject it instead.
            </Alert>
          ))}
        <div className="mt-4">
          <TextArea label={approve ? 'Note' : 'Reason (the investor will see it)'} optional={approve} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error && (
          <Alert tone="error" className="mt-3">
            {error}
          </Alert>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-line" onClick={onClose} disabled={busy}>
            Go back
          </button>
          <button type="submit" className="btn btn-brass" disabled={busy || (!approve && note.trim().length < 3) || (approve && !r.preview)} aria-busy={busy}>
            {busy && <Spinner />} {approve ? 'Approve' : 'Reject'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default function AdminRequestsPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('PENDING_REVIEW');
  const [action, setAction] = useState(null);
  const [done, setDone] = useState(null);
  const query = { status: status || undefined };
  const q = useQuery({ queryKey: ['admin-requests', query], queryFn: ({ signal }) => api.adminRequests(query, { signal }), placeholderData: keepPreviousData });
  const counts = q.data?.meta.counts;
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <AdminNav />
      <h1 className="text-4xl sm:text-5xl">Investment requests</h1>
      <p className="mt-3 max-w-2xl text-ink/75">
        Simulated investments and withdrawals from investors. Approving one values it at the latest published NAV on or before the day it was made. No money moves.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Segmented ariaLabel="Show requests" layoutId="admin-request-status" value={status} onChange={setStatus} options={FILTERS.map(([v, l]) => ({ value: v, label: v === 'PENDING_REVIEW' && counts ? `${l} ${counts.investment + counts.withdrawal}` : l }))} />
      </div>
      {done && (
        <Alert tone="success" className="mt-4">
          {done}
        </Alert>
      )}
      <div className="mt-5">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Requests could not be loaded" />
        ) : (
          <div className="cert overflow-x-auto">
            <table className="w-full min-w-[60rem] text-sm">
              <caption className="sr-only">Simulated requests</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Investor</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Request</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Asked for</th>
                  <th scope="col" className="px-3 py-3 font-semibold">If approved now / outcome</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {q.isLoading ? (
                  <SkeletonRows cols={6} rows={4} />
                ) : q.data.data.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-muted">
                      {status === 'PENDING_REVIEW' ? 'Nothing is waiting for review.' : 'No requests with this status.'}
                    </td>
                  </tr>
                ) : (
                  q.data.data.map((r) => (
                    <tr key={`${r.kind}-${r.id}`} className="border-b border-line/70 align-top last:border-0">
                      <td className="px-4 py-3">
                        <span className="font-semibold">{r.investorName}</span>
                        <span className="block text-xs text-muted">{r.investorEmail}</span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="text-xs font-semibold text-muted">{r.kind === 'INVESTMENT' ? 'Investment' : 'Withdrawal'}</span>
                        <Link to={`/funds/${r.fundId}`} className="link block">
                          {r.fundName}
                        </Link>
                        <span className="block text-xs text-muted">
                          {formatDateTime(r.createdAt)}
                          {r.dataProvenance === 'SAMPLE' ? ', sample' : ''}
                        </span>
                      </td>
                      <td className="num px-3 py-3 text-right font-semibold">{r.kind === 'INVESTMENT' ? formatMoney(r.amountBdt) : `${units(r.units)} units`}</td>
                      <td className="px-3 py-3">
                        {r.status === 'PENDING_REVIEW' ? (
                          r.preview ? (
                            <span className="num">
                              {r.kind === 'INVESTMENT' ? `${units(r.preview.units)} units` : formatMoney(r.preview.amountBdt)}
                              <span className="block text-xs text-muted">
                                NAV Tk {formatNav(r.preview.navValue, 4)} of {formatDate(r.preview.navDate)}
                              </span>
                            </span>
                          ) : (
                            <span className="text-loss">No NAV on or before the request date</span>
                          )
                        ) : (
                          <RequestOutcome r={r} />
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={r.status} />
                        {r.reviewerName && <span className="mt-1 block text-xs text-muted">by {r.reviewerName}</span>}
                      </td>
                      <td className="px-4 py-3">
                        {r.status === 'PENDING_REVIEW' && (
                          <div className="flex flex-wrap gap-1.5">
                            <button type="button" className="btn btn-brass btn-sm" onClick={() => (setDone(null), setAction({ r, approve: true }))}>
                              Approve
                            </button>
                            <button type="button" className="btn btn-line btn-sm border-loss text-loss" onClick={() => (setDone(null), setAction({ r, approve: false }))}>
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <ReviewDialog
        key={action ? `${action.r.kind}-${action.r.id}-${action.approve}` : 'none'}
        action={action}
        onClose={() => setAction(null)}
        onDone={(text) => {
          setAction(null);
          setDone(text);
          for (const key of ['admin-requests', 'admin-request-counts', 'portfolio']) qc.invalidateQueries({ queryKey: [key] });
        }}
      />
    </PageShell>
  );
}
