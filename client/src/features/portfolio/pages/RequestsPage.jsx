import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Alert, Dialog, SkeletonRows, Spinner, StatusBadge, formatDateTime } from '../../../components/ui';
import { formatDate, formatMoney, formatNav } from '../../../lib/format';
import { ErrorState } from '../../funds/components/Bits';
import PortfolioNav from '../components/PortfolioNav';
import { SimulatedBadge } from '../components/RequestDialogs';
import * as api from '../portfolioApi';

const units = (u) => (u ? Number(u).toLocaleString('en-US', { minimumFractionDigits: 6 }) : null);

export function RequestOutcome({ r }) {
  if (r.status === 'APPROVED') {
    return r.kind === 'INVESTMENT' ? (
      <span className="num">
        {units(r.units)} units at NAV Tk {formatNav(r.navValue, 4)}
        <span className="block text-xs text-muted">NAV of {formatDate(r.navDate)}</span>
      </span>
    ) : (
      <span className="num">
        {formatMoney(r.amountBdt)} at NAV Tk {formatNav(r.navValue, 4)}
        <span className="block text-xs text-muted">NAV of {formatDate(r.navDate)}</span>
      </span>
    );
  }
  if (r.status === 'REJECTED') return <span className="text-sm">{r.reviewNote}</span>;
  if (r.status === 'CANCELLED') return <span className="text-sm text-muted">Cancelled by you</span>;
  return <span className="text-sm text-muted">Valued when approved</span>;
}

export default function RequestsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['portfolio-requests'], queryFn: ({ signal }) => api.getMyRequests({ signal }) });
  const [cancel, setCancel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const doCancel = async () => {
    setBusy(true);
    try {
      await api.cancelRequest(cancel.kind, cancel.id);
      setMsg({ tone: 'success', text: 'Request cancelled.' });
      for (const key of ['portfolio', 'portfolio-requests']) qc.invalidateQueries({ queryKey: [key] });
    } catch (err) {
      setMsg({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
      setCancel(null);
    }
  };
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <PortfolioNav />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-4xl sm:text-5xl">Your requests</h1>
        <SimulatedBadge />
      </div>
      <p className="mt-3 max-w-2xl text-ink/75">
        Every simulated investment and withdrawal goes to an administrator first. You can cancel a request while it is waiting. To invest, open a{' '}
        <Link to="/funds" className="link">
          fund
        </Link>{' '}
        and press <strong>Simulate investment</strong>.
      </p>
      {msg && (
        <Alert tone={msg.tone} className="mt-5">
          {msg.text}
        </Alert>
      )}
      <div className="mt-8">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Your requests could not be loaded" />
        ) : (
          <div className="cert overflow-x-auto">
            <table className="w-full min-w-[52rem] text-sm">
              <caption className="sr-only">Your simulated requests</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Request</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Asked for</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Outcome</th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {q.isLoading ? (
                  <SkeletonRows cols={5} rows={4} />
                ) : q.data.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted">
                      No requests yet.
                    </td>
                  </tr>
                ) : (
                  q.data.map((r) => (
                    <tr key={`${r.kind}-${r.id}`} className="border-b border-line/70 align-top last:border-0">
                      <td className="px-4 py-3">
                        <span className="text-xs font-semibold text-muted">{r.kind === 'INVESTMENT' ? 'Investment' : 'Withdrawal'}</span>
                        <Link to={`/funds/${r.fundId}`} className="link block font-semibold">
                          {r.fundName}
                        </Link>
                        <span className="block text-xs text-muted">
                          {formatDateTime(r.createdAt)}
                          {r.dataProvenance === 'SAMPLE' ? ', sample data' : ''}
                        </span>
                      </td>
                      <td className="num px-3 py-3 text-right font-semibold">{r.kind === 'INVESTMENT' ? formatMoney(r.amountBdt) : `${units(r.units)} units`}</td>
                      <td className="px-3 py-3">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="px-3 py-3">
                        <RequestOutcome r={r} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.status === 'PENDING_REVIEW' && (
                          <button type="button" className="text-sm font-semibold text-loss hover:underline" onClick={() => setCancel(r)}>
                            Cancel<span className="sr-only"> this request</span>
                          </button>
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
      <Dialog open={Boolean(cancel)} onClose={() => !busy && setCancel(null)} title="Cancel this request?">
        {cancel && (
          <>
            <p className="text-ink/85">
              Your {cancel.kind === 'INVESTMENT' ? `request to invest ${formatMoney(cancel.amountBdt)}` : `request to withdraw ${units(cancel.units)} units`} in <strong>{cancel.fundName}</strong> will be
              cancelled.
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button type="button" className="btn btn-line" onClick={() => setCancel(null)} disabled={busy}>
                Keep it
              </button>
              <button type="button" className="btn btn-brass" onClick={doCancel} disabled={busy}>
                {busy && <Spinner />} Cancel request
              </button>
            </div>
          </>
        )}
      </Dialog>
    </PageShell>
  );
}
