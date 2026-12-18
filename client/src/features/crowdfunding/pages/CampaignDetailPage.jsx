import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { askUrl } from '../../assistant/assistantApi';
import { apiDownload } from '../../../lib/apiClient';
import { formatDate, formatFileSize } from '../../../lib/format';
import { Alert, Dialog, Field, Spinner, formatDateTime } from '../../../components/ui';
import { Rosette, WaveBand } from '../../../components/Guilloche';
import { EASE, PageShell } from '../../../components/Motion';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import { useAuth } from '../../auth/AuthContext';
import { CATEGORY_LABEL, CampaignStatus, DOC_TYPE_LABEL, ProgressStrip, SimulationNote, timingText, tk } from '../components/CampaignBits';
import * as api from '../campaignApi';

const STATUS_NOTE = {
  APPROVED: 'Approved by FundBridge. Contributions open on the start date.',
  FUNDED: 'This campaign reached its target. In a real platform the money would now go to the organizer; here nothing moves.',
  UNSUCCESSFUL: 'This campaign closed below its target. Under the all-or-nothing rule, nothing is released.',
  COMPLETED: 'The organizer delivered the final milestone and FundBridge marked the campaign completed.',
  SUSPENDED: 'FundBridge has paused this campaign. No contributions can be recorded until it is resumed.',
  CANCELLED: 'This campaign was cancelled. Its simulated contributions were reversed.',
};

const STEP_LABEL = {
  DRAFT: 'Draft created',
  SUBMITTED: 'Submitted for review',
  UNDER_REVIEW: 'Review started',
  CHANGES_REQUESTED: 'Changes requested',
  APPROVED: 'Approved',
  OPEN: 'Opened for contributions',
  FUNDED: 'Target reached',
  UNSUCCESSFUL: 'Closed below target',
  COMPLETED: 'Completed',
  SUSPENDED: 'Paused',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};
const BY_LABEL = { OWNER: 'organizer', ADMIN: 'administrator', SYSTEM: 'automatic' };

function Section({ title, children }) {
  return (
    <section className="border-t border-line pt-6">
      <h2 className="text-2xl">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const Prose = ({ text }) =>
  text ? (
    <div className="max-w-[68ch] space-y-3 leading-relaxed text-ink/85">
      {text.split(/\n{2,}/).map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  ) : (
    <p className="text-sm text-muted">Not written yet.</p>
  );

/** Record a simulated contribution. One Idempotency-Key per attempt, so pressing twice records once. */
function ContributeBox({ c }) {
  const { status: authStatus, hasRole } = useAuth();
  const { pathname } = useLocation();
  const qc = useQueryClient();
  const limits = useQuery({ queryKey: ['campaign-limits'], queryFn: ({ signal }) => api.getLimits({ signal }), staleTime: 60_000 });
  const [amount, setAmount] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const key = useRef(null);

  if (c.status !== 'OPEN') return null;
  if (authStatus !== 'signedIn') {
    return (
      <div className="mt-5">
        <Link to={`/login?next=${encodeURIComponent(pathname)}`} className="btn btn-brass w-full">
          Sign in to contribute
        </Link>
        <p className="mt-2 text-center text-xs text-mint">Investor accounts can record simulated contributions.</p>
      </div>
    );
  }
  if (!hasRole('INVESTOR')) return <p className="mt-5 text-sm text-mint">Only investor accounts can contribute to campaigns.</p>;

  const remaining = Math.max(0, Number(c.targetAmountBdt) - Number(c.raisedBdt));
  const L = limits.data;
  const quick = L ? [L.minContributionBdt, 5000, 10000, 25000].filter((v, i, a) => v >= L.minContributionBdt && v <= Math.min(L.maxContributionBdt, remaining || Infinity) && a.indexOf(v) === i) : [];
  const n = Number(amount);
  const localProblem =
    !amount ? null : !/^\d+(\.\d{1,2})?$/.test(amount) ? 'Enter an amount in taka, like 5000.' : L && n < L.minContributionBdt ? `At least ${tk(L.minContributionBdt)}.` : L && n > L.maxContributionBdt ? `At most ${tk(L.maxContributionBdt)} at a time.` : !L?.allowOverfunding && n > remaining ? `Only ${tk(remaining)} is left to reach the target.` : null;

  const open = (e) => {
    e.preventDefault();
    setError(null);
    setDone(null);
    if (!amount || localProblem) {
      setError(localProblem || 'Enter an amount.');
      return;
    }
    key.current = key.current || api.newIdempotencyKey();
    setConfirming(true);
  };
  const confirm = async () => {
    setBusy(true);
    try {
      const r = await api.contribute(c.id, amount, key.current);
      key.current = null;
      setConfirming(false);
      setDone(r);
      setAmount('');
      qc.invalidateQueries({ queryKey: ['campaign', String(c.id)] });
      qc.invalidateQueries({ queryKey: ['campaigns'] });
      qc.invalidateQueries({ queryKey: ['my-contributions'] });
    } catch (err) {
      setConfirming(false);
      // A refused amount is final for that attempt: the next try gets a new key.
      if (err.status && err.status < 500) key.current = null;
      setError(err.fieldMap?.().amountBdt || err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="mt-5 rounded-xl bg-paper p-4 text-ink shadow-[inset_0_0_0_1px_rgb(233_205_132/0.6)]" onSubmit={open} noValidate>
      <Field label="Amount to contribute (Tk)" error={error} hint={L ? `${tk(L.minContributionBdt)} to ${tk(L.maxContributionBdt)} at a time${L.perInvestorCapBdt ? `, up to ${tk(L.perInvestorCapBdt)} per campaign` : ''}.` : undefined}>
        {(a11y) => (
          <input
            {...a11y}
            inputMode="decimal"
            autoComplete="off"
            className={`field num text-lg ${error ? 'border-loss' : ''}`}
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value.replace(/[^\d.]/g, ''));
              setError(null);
              key.current = null; // a new amount is a new attempt
            }}
            placeholder="5000"
          />
        )}
      </Field>
      {quick.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Quick amounts">
          {quick.map((v) => (
            <button
              key={v}
              type="button"
              className="num rounded-md border border-note/40 px-2 py-1 text-xs font-semibold text-note transition-colors hover:bg-note hover:text-paper"
              onClick={() => {
                setAmount(String(v));
                setError(null);
                key.current = null;
              }}
            >
              {tk(v)}
            </button>
          ))}
        </div>
      )}
      <button type="submit" className="btn btn-brass mt-4 w-full" data-ripple>
        Contribute
      </button>
      <AnimatePresence>
        {done && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4 rounded-lg border border-gain/40 bg-[#e8f5ec] px-4 py-3 text-sm text-[#0d5c2d]" role="status">
            <strong>{tk(done.contribution.amountBdt)} recorded.</strong> {done.message}{' '}
            <Link to="/contributions" className="font-semibold underline">
              See your contributions
            </Link>
          </motion.div>
        )}
      </AnimatePresence>

      <Dialog open={confirming} onClose={() => !busy && setConfirming(false)} title="Record this contribution?">
        <p className="text-ink/85">
          <span className="num font-display text-3xl text-ink">{tk(amount)}</span>
          <br />
          to <strong>{c.title}</strong>
        </p>
        <SimulationNote className="mt-4" />
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-line" onClick={() => setConfirming(false)} disabled={busy}>
            Go back
          </button>
          <button type="button" className="btn btn-brass" onClick={confirm} disabled={busy} aria-busy={busy}>
            {busy && <Spinner />} Record contribution
          </button>
        </div>
      </Dialog>
    </form>
  );
}

function OwnerOrAdminPanel({ c }) {
  if (c.viewer === 'PUBLIC') return null;
  const s = c.contributionSummary;
  return (
    <div className="cert mt-6 p-5">
      <h2 className="text-xl">{c.viewer === 'OWNER' ? 'You organize this campaign' : 'Administrator view'}</h2>
      {s && (
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-paper-2/70 p-2">
            <dd className="num font-display text-xl">{s.contributions}</dd>
            <dt className="text-xs text-muted">Contributions</dt>
          </div>
          <div className="rounded-lg bg-paper-2/70 p-2">
            <dd className="num font-display text-xl">{s.contributors}</dd>
            <dt className="text-xs text-muted">Contributors</dt>
          </div>
          <div className="rounded-lg bg-paper-2/70 p-2">
            <dd className="num font-display text-xl">{tk(Math.round(Number(s.averageBdt)))}</dd>
            <dt className="text-xs text-muted">Average</dt>
          </div>
        </dl>
      )}
      <p className="mt-3 text-xs text-muted">Totals only. Who contributed is never shown to organizers.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {c.viewer === 'OWNER' && (
          <Link to={`/organizer/campaigns/${c.id}`} className="btn btn-line btn-sm">
            {c.editable ? 'Edit campaign' : 'Manage campaign'}
          </Link>
        )}
        {c.viewer === 'ADMIN' && (
          <Link to={`/admin/campaigns?focus=${c.id}`} className="btn btn-line btn-sm">
            Open in campaign review
          </Link>
        )}
      </div>
    </div>
  );
}

export default function CampaignDetailPage() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['campaign', id], queryFn: ({ signal }) => api.getCampaign(id, { signal }) });
  const prevRaised = useRef(null);
  const [bump, setBump] = useState(false);
  useEffect(() => {
    if (!q.data) return undefined;
    if (prevRaised.current !== null && prevRaised.current !== q.data.raisedBdt) {
      setBump(true);
      const t = setTimeout(() => setBump(false), 900);
      prevRaised.current = q.data.raisedBdt;
      return () => clearTimeout(t);
    }
    prevRaised.current = q.data.raisedBdt;
    return undefined;
  }, [q.data]);

  if (q.isLoading) {
    return (
      <PageShell className="wrap pb-24 pt-8">
        <SkeletonBlock className="h-72" />
      </PageShell>
    );
  }
  if (q.isError) {
    return (
      <PageShell className="wrap max-w-xl pb-24 pt-10">
        <ErrorState error={q.error} title={q.error.status === 404 ? 'Campaign not found' : 'The campaign could not be loaded'} onRetry={q.error.status === 404 ? undefined : () => q.refetch()} />
        <Link to="/campaigns" className="link mt-4 inline-block">
          All campaigns
        </Link>
      </PageShell>
    );
  }
  const c = q.data;
  const note = STATUS_NOTE[c.status];
  return (
    <PageShell className="wrap pb-28 pt-6 sm:pt-8">
      <Link to="/campaigns" className="link text-sm">
        All campaigns
      </Link>

      <header className="cert-deep mt-3 overflow-hidden">
        <WaveBand className="block h-3 w-full opacity-80" />
        <Rosette size={380} tone="deep" spin className="pointer-events-none absolute -left-32 -bottom-40 opacity-25" />
        <div className="relative grid gap-8 p-6 sm:p-9 lg:grid-cols-[1.35fr_1fr]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip bg-white/10 text-mint">{c.categoryName || CATEGORY_LABEL[c.categoryCode]}</span>
              {c.dataProvenance === 'SAMPLE' && <span className="chip bg-[#fff3d6] text-brass-ink">Sample campaign</span>}
              <CampaignStatus campaign={c} publicView={c.viewer === 'PUBLIC'} />
            </div>
            <h1 className="mt-4 text-3xl text-[#f3ead0] sm:text-[2.5rem] sm:leading-tight">{c.title}</h1>
            <p className="mt-2 text-mint">
              Organized by <span className="text-[#f3ead0]">{c.organizationName || c.organizerName}</span>
              {c.district ? ` in ${c.district}` : ''}
            </p>
            <p className="mt-5 max-w-[60ch] text-lg leading-relaxed text-[#e8f1ec]">{c.summary}</p>
            <p className="mt-5 text-sm text-mint">
              {c.startDate && `Runs ${formatDate(c.startDate)} to ${formatDate(c.endDate)}.`} All-or-nothing.
            </p>
          </div>

          <div className="rounded-xl border border-brass-2/30 bg-deep-2/70 p-5">
            <p className="text-sm text-mint">Recorded so far</p>
            <p className={`num mt-1 font-display text-5xl leading-none text-[#f3ead0] transition-colors duration-700 ${bump ? 'text-brass-2' : ''}`}>{tk(c.raisedBdt)}</p>
            <p className="num mt-2 text-sm text-mint">of a {tk(c.targetAmountBdt)} target</p>
            <div className="mt-4">
              <ProgressStrip pct={c.progressPct} size="lg" label={`${c.progressPct}% of the target recorded`} />
            </div>
            <dl className="num mt-4 grid grid-cols-3 gap-3 text-sm">
              <div>
                <dt className="text-xs text-mint">Reached</dt>
                <dd className="font-semibold text-[#f3ead0]">{c.progressPct}%</dd>
              </div>
              <div>
                <dt className="text-xs text-mint">Contributors</dt>
                <dd className="font-semibold text-[#f3ead0]">{c.contributorCount}</dd>
              </div>
              <div>
                <dt className="text-xs text-mint">Timing</dt>
                <dd className="font-semibold text-[#f3ead0]">{timingText(c) || '–'}</dd>
              </div>
            </dl>
            <ContributeBox c={c} />
          </div>
        </div>
      </header>

      {note && (
        <Alert tone={['SUSPENDED', 'CANCELLED'].includes(c.status) ? 'error' : 'info'} className="mt-6">
          {note}
        </Alert>
      )}
      {c.viewer !== 'PUBLIC' && c.reviewComment && ['CHANGES_REQUESTED', 'REJECTED', 'SUSPENDED', 'CANCELLED'].includes(c.status) && (
        <Alert tone="error" className="mt-3">
          <strong>Reviewer&rsquo;s note:</strong> {c.reviewComment}
        </Alert>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-8">
          <Section title="About the project">
            <Prose text={c.description} />
          </Section>
          <Section title="How the money would be used">
            <Prose text={c.useOfFunds} />
          </Section>
          <Section title="Return model">
            <Prose text={c.returnModel} />
            <p className="mt-3 text-sm text-muted">Described by the organizer. FundBridge does not promise any return.</p>
          </Section>
          <section className="rounded-xl border-2 border-loss/30 bg-[#fdf3f2] p-5 sm:p-6">
            <h2 className="text-2xl">Risks</h2>
            <div className="mt-3">
              <Prose text={c.riskDisclosure} />
            </div>
          </section>
        </div>

        <aside className="space-y-8">
          <SimulationNote className="cert p-5" />
          <Section title="Documents">
            {c.documents.length === 0 ? (
              <p className="text-sm text-muted">No documents.</p>
            ) : (
              <ul className="space-y-2">
                {c.documents.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 rounded-lg border border-line bg-white/50 p-3">
                    <span aria-hidden="true" className="grid h-10 w-8 shrink-0 place-items-center rounded-sm border border-loss/30 bg-[#fdeceb] text-[10px] font-bold text-loss">
                      PDF
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{d.title}</span>
                      <span className="block text-xs text-muted">
                        {DOC_TYPE_LABEL[d.docType]}, {formatFileSize(d.sizeBytes)}
                      </span>
                    </span>
                    <button type="button" className="btn btn-line btn-sm" onClick={() => apiDownload(d.downloadUrl.replace(/^\/api/, ''), undefined, d.originalFileName)}>
                      Download<span className="sr-only"> {d.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {c.documents.length > 0 && ['APPROVED', 'OPEN', 'FUNDED', 'UNSUCCESSFUL', 'COMPLETED'].includes(c.status) && (
              <Link to={askUrl({ type: 'CAMPAIGN', id: c.id })} className="btn btn-line btn-sm mt-3 w-full">
                Ask about these documents
              </Link>
            )}
          </Section>
          <Section title="Updates from the organizer">
            {c.updates.length === 0 ? (
              <p className="text-sm text-muted">No updates yet.</p>
            ) : (
              <ol className="space-y-4">
                {c.updates.map((u) => (
                  <li key={u.id} className="border-l-2 border-brass pl-4">
                    <p className="text-xs text-muted">{formatDateTime(u.createdAt)}</p>
                    <p className="font-semibold">{u.title}</p>
                    <p className="mt-1 text-sm text-ink/80">{u.body}</p>
                  </li>
                ))}
              </ol>
            )}
          </Section>
          <Section title="Campaign history">
            <ol className="relative space-y-3 border-l border-line pl-5">
              {c.history.map((h, i) => (
                <motion.li key={`${h.to}-${h.at}`} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04, duration: 0.3, ease: EASE }} className="relative">
                  <span aria-hidden="true" className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-paper bg-note" />
                  <p className="text-sm font-semibold">{STEP_LABEL[h.to] || h.to}</p>
                  <p className="text-xs text-muted">
                    {formatDateTime(h.at)}
                    {h.by ? `, ${BY_LABEL[h.by]}` : ''}
                    {h.actorName ? ` (${h.actorName})` : ''}
                  </p>
                  {h.comment && <p className="mt-1 text-sm text-ink/80">&ldquo;{h.comment}&rdquo;</p>}
                </motion.li>
              ))}
            </ol>
          </Section>
          <OwnerOrAdminPanel c={c} />
          <p className="text-xs text-muted">
            Something wrong with this campaign?{' '}
            <Link to={`/complaints?category=CAMPAIGN&about=${encodeURIComponent(`/campaigns/${c.id}`)}`} className="underline">
              Report it
            </Link>
          </p>
        </aside>
      </div>
    </PageShell>
  );
}
