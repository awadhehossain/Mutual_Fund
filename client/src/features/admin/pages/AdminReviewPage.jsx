import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { EASE, PageShell } from '../../../components/Motion';
import { Rosette } from '../../../components/Guilloche';
import { Alert, Dialog, Spinner, StatusBadge, SubmitButton, TextArea, formatDateTime } from '../../../components/ui';
import { formatDate, formatNav, formatPct } from '../../../lib/format';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import * as api from '../../manage/manageApi';
import AdminNav from '../components/AdminNav';

/** Asks for the reason when rejecting NAVs or sending a fund back. */
function ReasonDialog({ open, title, intro, actionLabel, onClose, onConfirm }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await onConfirm(note);
            setNote('');
            onClose();
          } catch (err) {
            setError(err.fieldMap?.().note || err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-ink/80">{intro}</p>
        <TextArea label="Reason (the fund manager sees this)" value={note} error={error} onChange={(e) => setNote(e.target.value)} />
        <SubmitButton busy={busy} busyText="Saving" className="btn btn-brass">
          {actionLabel}
        </SubmitButton>
      </form>
    </Dialog>
  );
}

function NavGroup({ fundName, fundId, rows, onDone }) {
  const [selected, setSelected] = useState(() => new Set(rows.map((r) => r.id)));
  const [rejecting, setRejecting] = useState(false);
  const [result, setResult] = useState(null);
  const ids = rows.filter((r) => selected.has(r.id)).map((r) => r.id);
  const approve = useMutation({
    mutationFn: () => api.approveNav(ids),
    onSuccess: (r) => {
      setResult({ tone: 'success', text: `${r.approved} NAV${r.approved === 1 ? '' : 's'} approved and published.` });
      onDone();
    },
    onError: (err) => setResult({ tone: 'error', text: err.message }),
  });
  const toggle = (id) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  return (
    <motion.article layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40 }} transition={{ duration: 0.3, ease: EASE }} className="cert p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="mr-auto text-xl">
          <Link to={`/manage/funds/${fundId}?tab=nav`} className="hover:underline">
            {fundName}
          </Link>
        </h3>
        <span className="text-sm text-muted">
          from {rows[0].submittedBy?.name || 'a former user'}, {formatDateTime(rows[0].submittedAt)}
        </span>
      </div>
      {result && <Alert tone={result.tone} className="mt-3">{result.text}</Alert>}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="sr-only">NAV values waiting for review for {fundName}</caption>
          <thead className="border-b border-line text-left text-xs text-muted">
            <tr>
              <th scope="col" className="py-2 pr-2">
                <input
                  type="checkbox"
                  aria-label="Select all"
                  className="h-4 w-4 accent-note"
                  checked={selected.size === rows.length}
                  onChange={(e) => setSelected(new Set(e.target.checked ? rows.map((r) => r.id) : []))}
                />
              </th>
              <th scope="col" className="px-2 py-2 font-semibold">NAV date</th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">Market NAV</th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">Cost NAV</th>
              <th scope="col" className="px-2 py-2 font-semibold">Replaces</th>
              <th scope="col" className="px-2 py-2 font-semibold">Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line/60 last:border-0">
                <td className="py-2 pr-2">
                  <input type="checkbox" aria-label={`Select ${formatDate(r.navDate)}`} className="h-4 w-4 accent-note" checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
                </td>
                <th scope="row" className="px-2 py-2 text-left font-semibold whitespace-nowrap">{formatDate(r.navDate)}</th>
                <td className="num px-2 py-2 text-right font-semibold">{formatNav(r.navValue)}</td>
                <td className="num px-2 py-2 text-right text-muted">{r.navAtCost ? formatNav(r.navAtCost) : '–'}</td>
                <td className="num px-2 py-2 text-muted">
                  {r.currentNavValue ? (
                    <>
                      {formatNav(r.currentNavValue)}{' '}
                      <span className="text-xs">({formatPct((Number(r.navValue) / Number(r.currentNavValue) - 1) * 100)})</span>
                    </>
                  ) : (
                    'New date'
                  )}
                </td>
                <td className="px-2 py-2 text-muted">{r.source || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn btn-brass btn-sm" disabled={!ids.length || approve.isPending} onClick={() => approve.mutate()}>
          {approve.isPending && <Spinner />} Approve {ids.length || ''}
        </button>
        <button type="button" className="btn btn-line btn-sm border-loss text-loss [background-image:linear-gradient(var(--color-loss),var(--color-loss))]" disabled={!ids.length} onClick={() => setRejecting(true)}>
          Reject {ids.length || ''}
        </button>
      </div>
      <ReasonDialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        title={`Reject ${ids.length} NAV${ids.length === 1 ? '' : 's'}`}
        intro="The values stay off the fund page. The fund manager sees your reason and can send a corrected value."
        actionLabel="Reject"
        onConfirm={async (note) => {
          await api.rejectNav(ids, note);
          onDone();
        }}
      />
    </motion.article>
  );
}

function FundWaiting({ f, onDone }) {
  const [returning, setReturning] = useState(false);
  const [result, setResult] = useState(null);
  const publish = useMutation({
    mutationFn: () => api.setFundStatus(f.id, 'PUBLISHED'),
    onSuccess: onDone,
    onError: (err) => setResult({ tone: 'error', text: err.message }),
  });
  return (
    <motion.article layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40 }} className="cert p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <h3 className="text-xl">{f.name}</h3>
          <p className="mt-1 text-sm text-muted">
            {f.amcName}, {f.category}. Sent {formatDateTime(f.reviewRequestedAt)}.
          </p>
        </div>
        {f.dataProvenance === 'SAMPLE' && <span className="chip chip-open">Sample data</span>}
      </div>
      <p className="mt-3 text-sm">
        {f.publishedNavCount} approved NAV{f.publishedNavCount === 1 ? '' : 's'}
        {f.pendingNavCount ? `, ${f.pendingNavCount} still waiting above` : ''}.
      </p>
      {result && <Alert tone={result.tone} className="mt-3">{result.text}</Alert>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to={`/funds/${f.id}`} className="btn btn-line btn-sm">
          Preview
        </Link>
        <button
          type="button"
          className="btn btn-brass btn-sm"
          disabled={publish.isPending || f.publishedNavCount === 0}
          title={f.publishedNavCount === 0 ? 'Approve at least one NAV first' : undefined}
          onClick={() => publish.mutate()}
        >
          {publish.isPending && <Spinner />} Publish
        </button>
        <button type="button" className="btn btn-line btn-sm" onClick={() => setReturning(true)}>
          Send back
        </button>
      </div>
      <ReasonDialog
        open={returning}
        onClose={() => setReturning(false)}
        title="Send back to the fund manager"
        intro="The fund stays a draft. The fund manager sees your note on their page."
        actionLabel="Send back"
        onConfirm={async (note) => {
          await api.returnFund(f.id, note);
          onDone();
        }}
      />
    </motion.article>
  );
}

export default function AdminReviewPage() {
  const qc = useQueryClient();
  const queue = useQuery({ queryKey: ['admin-review'], queryFn: ({ signal }) => api.getReviewQueue({ signal }) });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['admin-review'] });
    qc.invalidateQueries({ queryKey: ['admin-review-counts'] });
    qc.invalidateQueries({ queryKey: ['funds'] });
  };
  const groups = useMemo(() => {
    const map = new Map();
    for (const s of queue.data?.navSubmissions ?? []) {
      const key = `${s.fundId}|${s.batchId}`;
      if (!map.has(key)) map.set(key, { key, fundId: s.fundId, fundName: s.fundName, rows: [] });
      map.get(key).rows.push(s);
    }
    return [...map.values()];
  }, [queue.data]);

  const empty = queue.data && groups.length === 0 && queue.data.funds.length === 0;
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <AdminNav />
      <h1 className="text-4xl sm:text-5xl">Review queue</h1>
      <p className="mt-3 max-w-2xl text-ink/75">
        NAVs from fund managers go live only after you approve them, and draft funds are published only by an administrator. You can&rsquo;t
        review something you sent in yourself.
      </p>
      {queue.isLoading ? (
        <SkeletonBlock className="mt-8 h-64" />
      ) : queue.isError ? (
        <div className="mt-8">
          <ErrorState error={queue.error} onRetry={() => queue.refetch()} title="The review queue could not be loaded" />
        </div>
      ) : empty ? (
        <div className="cert mt-8 flex flex-col items-center p-10 text-center">
          <Rosette size={90} />
          <p className="mt-4 font-display text-2xl">Nothing waiting for review</p>
          <p className="mt-1 text-sm text-muted">New NAV submissions and funds sent for review appear here.</p>
        </div>
      ) : (
        <div className="mt-8 grid gap-10 xl:grid-cols-[1.5fr_1fr]">
          <section aria-labelledby="nav-q">
            <h2 id="nav-q" className="mb-4 flex items-center gap-2 text-2xl">
              NAV values <StatusBadge status="PENDING" label={`${queue.data.counts.pendingNav} waiting`} />
            </h2>
            <div className="space-y-5">
              <AnimatePresence initial={false}>
                {groups.map((g) => (
                  <NavGroup key={g.key} fundName={g.fundName} fundId={g.fundId} rows={g.rows} onDone={refresh} />
                ))}
              </AnimatePresence>
              {groups.length === 0 && <p className="text-sm text-muted">No NAV values waiting.</p>}
            </div>
          </section>
          <section aria-labelledby="fund-q">
            <h2 id="fund-q" className="mb-4 flex items-center gap-2 text-2xl">
              Funds to publish <StatusBadge status="PENDING" label={`${queue.data.counts.fundsWaiting} waiting`} />
            </h2>
            <div className="space-y-5">
              <AnimatePresence initial={false}>
                {queue.data.funds.map((f) => (
                  <FundWaiting key={f.id} f={f} onDone={refresh} />
                ))}
              </AnimatePresence>
              {queue.data.funds.length === 0 && <p className="text-sm text-muted">No funds waiting.</p>}
            </div>
          </section>
        </div>
      )}
    </PageShell>
  );
}
