import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell, Segmented } from '../../../components/Motion';
import { Alert, Dialog, SkeletonRows, Spinner, StatusBadge, SubmitButton, TextArea, TextInput, formatDateTime } from '../../../components/ui';
import { ErrorState } from '../../funds/components/Bits';
import { ProgressStrip, tk } from '../../crowdfunding/components/CampaignBits';
import * as api from '../../crowdfunding/campaignApi';
import AdminNav from '../components/AdminNav';

const MOVE = {
  UNDER_REVIEW: { label: 'Start review', tone: 'brass' },
  APPROVED: { label: 'Approve', tone: 'brass' },
  CHANGES_REQUESTED: { label: 'Request changes', tone: 'line' },
  REJECTED: { label: 'Reject', tone: 'danger' },
  OPEN: { label: 'Open now', resume: 'Resume', tone: 'brass' },
  SUSPENDED: { label: 'Pause', tone: 'danger' },
  CANCELLED: { label: 'Cancel', tone: 'danger' },
  COMPLETED: { label: 'Mark completed', tone: 'brass' },
};
const DONE = {
  UNDER_REVIEW: 'review started',
  APPROVED: 'approved',
  CHANGES_REQUESTED: 'changes requested',
  REJECTED: 'rejected',
  OPEN: 'opened',
  SUSPENDED: 'paused',
  CANCELLED: 'cancelled',
  COMPLETED: 'marked completed',
};
const EXPLAIN = {
  UNDER_REVIEW: 'The organizer will see that the review has started.',
  APPROVED: 'The campaign becomes public. It opens on its start date, or when you open it.',
  CHANGES_REQUESTED: 'The organizer can edit the campaign again and resubmit. Say exactly what to change.',
  REJECTED: 'The campaign is closed for good. The organizer sees your reason.',
  OPEN: 'Investors can record contributions until the deadline.',
  SUSPENDED: 'No contributions can be recorded while it is paused. The reason is kept in the history.',
  CANCELLED: 'The campaign is closed for good. Any simulated contributions are reversed.',
  COMPLETED: 'Confirms that the organizer delivered the final milestone.',
};
const FILTERS = [
  ['', 'All'],
  ['SUBMITTED', 'Submitted'],
  ['UNDER_REVIEW', 'Under review'],
  ['APPROVED', 'Approved'],
  ['OPEN', 'Open'],
  ['FUNDED', 'Funded'],
  ['SUSPENDED', 'Paused'],
];

function MoveDialog({ move, onClose, onDone }) {
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setComment('');
    setError(null);
  }, [move]);
  if (!move) return <Dialog open={false} onClose={onClose} title="" />;
  const { c, to, commentRequired } = move;
  const meta = MOVE[to];
  const label = to === 'OPEN' && c.status === 'SUSPENDED' ? meta.resume : meta.label;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.moveCampaign(c.id, to, comment.trim() || undefined);
      onDone(`${c.title}: ${to === 'OPEN' && c.status === 'SUSPENDED' ? 'resumed' : DONE[to]}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={() => !busy && onClose()} title={`${label}?`}>
      <form onSubmit={submit} noValidate>
        <p className="font-semibold">{c.title}</p>
        <p className="mt-1 text-sm text-ink/80">{EXPLAIN[to]}</p>
        <div className="mt-4">
          <TextArea
            label={commentRequired ? 'Reason (the organizer will see it)' : 'Note'}
            optional={!commentRequired}
            rows={3}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            error={error && commentRequired && comment.trim().length < 3 ? 'Write a short reason.' : null}
          />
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
          <button type="submit" className="btn btn-brass" disabled={busy || (commentRequired && comment.trim().length < 3)} aria-busy={busy}>
            {busy && <Spinner />} {label}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function SettingsCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['crowdfunding-settings'], queryFn: ({ signal }) => api.getCrowdfundingSettings({ signal }) });
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState(null);
  useEffect(() => {
    if (!q.data) return;
    const v = Object.fromEntries(q.data.map((s) => [s.key.replace('crowdfunding.', ''), s.value]));
    setForm({
      minContributionBdt: String(v.minContributionBdt),
      maxContributionBdt: String(v.maxContributionBdt),
      perInvestorCapBdt: v.perInvestorCapBdt === null ? '' : String(v.perInvestorCapBdt),
      maxCampaignDays: String(v.maxCampaignDays),
      allowOverfunding: v.allowOverfunding,
    });
  }, [q.data]);
  if (!form) return null;
  const bind = (k) => ({ value: form[k], inputMode: 'numeric', error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value.replace(/\D/g, '') })) });
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErrors({});
    try {
      await api.saveCrowdfundingSettings({
        minContributionBdt: Number(form.minContributionBdt),
        maxContributionBdt: Number(form.maxContributionBdt),
        perInvestorCapBdt: form.perInvestorCapBdt === '' ? null : Number(form.perInvestorCapBdt),
        maxCampaignDays: Number(form.maxCampaignDays),
        allowOverfunding: form.allowOverfunding,
      });
      setMsg({ tone: 'success', text: 'Settings saved. They apply to the next contribution.' });
      qc.invalidateQueries({ queryKey: ['crowdfunding-settings'] });
      qc.invalidateQueries({ queryKey: ['campaign-limits'] });
    } catch (err) {
      setErrors(err.fieldMap?.() || {});
      setMsg({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };
  const runJob = async () => {
    setJob({ busy: true });
    try {
      const r = await api.runSchedule();
      setJob({ text: `Opened ${r.opened.length}, funded ${r.funded.length}, closed below target ${r.unsuccessful.length}.` });
      qc.invalidateQueries({ queryKey: ['admin-campaigns'] });
    } catch (err) {
      setJob({ text: err.message, error: true });
    }
  };
  return (
    <section className="cert mt-10 p-6">
      <h2 className="text-2xl">Contribution limits</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">Every change is written to the audit log. Amounts are in taka.</p>
      <form className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={save} noValidate>
        <TextInput label="Smallest contribution" {...bind('minContributionBdt')} />
        <TextInput label="Largest contribution" {...bind('maxContributionBdt')} />
        <TextInput label="Per investor, per campaign" optional hint="Leave empty for no cap" {...bind('perInvestorCapBdt')} />
        <TextInput label="Longest campaign (days)" {...bind('maxCampaignDays')} />
        <label className="flex items-start gap-3 sm:col-span-2 lg:col-span-4">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-note" checked={form.allowOverfunding} onChange={(e) => setForm((f) => ({ ...f, allowOverfunding: e.target.checked }))} />
          <span>
            <span className="font-semibold">Allow contributions past the target</span>
            <span className="block text-sm text-muted">Off by default: once a campaign reaches its target it stops taking contributions.</span>
          </span>
        </label>
        {msg && (
          <Alert tone={msg.tone} className="sm:col-span-2 lg:col-span-4">
            {msg.text}
          </Alert>
        )}
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
          <SubmitButton busy={busy} className="btn btn-brass">
            Save limits
          </SubmitButton>
        </div>
      </form>
      <div className="mt-6 border-t border-line pt-5">
        <h3 className="text-lg">Deadlines and start dates</h3>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          The server checks every five minutes: approved campaigns open on their start date, and open campaigns close after their deadline as
          funded or below target. You can run the check now.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-line btn-sm" onClick={runJob} disabled={job?.busy}>
            {job?.busy && <Spinner />} Run the check now
          </button>
          {job?.text && <span className={`text-sm ${job.error ? 'text-loss' : 'text-ink/80'}`} role="status">{job.text}</span>}
        </div>
      </div>
    </section>
  );
}

export default function AdminCampaignsPage() {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const focus = Number(params.get('focus')) || null;
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [move, setMove] = useState(null);
  const [done, setDone] = useState(null);
  const query = { status: status || undefined, search: search.trim() || undefined, limit: 50 };
  const q = useQuery({ queryKey: ['admin-campaigns', query], queryFn: ({ signal }) => api.adminCampaigns(query, { signal }), placeholderData: keepPreviousData });
  const counts = q.data?.meta.counts || {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <AdminNav />
      <h1 className="text-4xl sm:text-5xl">Campaign review</h1>
      <p className="mt-3 max-w-2xl text-ink/75">
        Read each submitted campaign and its documents, then approve it, ask for changes or reject it. Only the moves allowed from a
        campaign&rsquo;s current status are offered.
      </p>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Segmented
          ariaLabel="Show campaigns with status"
          layoutId="admin-campaign-status"
          value={status}
          onChange={setStatus}
          options={FILTERS.map(([v, l]) => ({ value: v, label: `${l} ${v ? counts[v] || 0 : total}` }))}
        />
        <div className="min-w-56 flex-1 sm:max-w-xs">
          <label htmlFor="admin-campaign-search" className="sr-only">
            Search campaigns
          </label>
          <input id="admin-campaign-search" type="search" className="field" placeholder="Search title, organizer, district" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      {done && (
        <Alert tone="success" className="mt-4">
          {done}
        </Alert>
      )}

      <div className="mt-5">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Campaigns could not be loaded" />
        ) : (
          <div className="cert overflow-x-auto">
            <table className="w-full min-w-[58rem] text-sm">
              <caption className="sr-only">Campaigns</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Campaign</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="w-44 px-3 py-3 font-semibold">Progress</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Submitted</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {q.isLoading ? (
                  <SkeletonRows cols={5} />
                ) : q.data.data.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted">
                      No campaigns with this status.
                    </td>
                  </tr>
                ) : (
                  q.data.data.map((c) => (
                    <tr key={c.id} className={`border-b border-line/70 align-top last:border-0 ${focus === c.id ? 'bg-[#fff3d6]/60' : ''}`}>
                      <td className="px-4 py-3">
                        <Link to={`/campaigns/${c.id}`} className="link font-semibold">
                          {c.title}
                        </Link>
                        <span className="block text-xs text-muted">
                          {c.organizationName || 'No organizer profile'}
                          {c.district ? `, ${c.district}` : ''}
                        </span>
                        {c.reviewComment && ['CHANGES_REQUESTED', 'REJECTED', 'SUSPENDED'].includes(c.status) && <span className="mt-1 block text-xs text-ink/70">Note: {c.reviewComment}</span>}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="px-3 py-3">
                        {c.targetAmountBdt ? (
                          <>
                            <ProgressStrip pct={c.progressPct} />
                            <span className="num mt-1 block text-xs text-muted">
                              {tk(c.raisedBdt)} of {tk(c.targetAmountBdt)}
                            </span>
                          </>
                        ) : (
                          <span className="text-muted">No target yet</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-muted">{c.submittedAt ? formatDateTime(c.submittedAt) : '–'}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {c.allowedMoves.length === 0 && <span className="text-xs text-muted">No action</span>}
                          {c.allowedMoves.map((m) => {
                            const meta = MOVE[m.to];
                            const blocked = m.to === 'COMPLETED' && !c.finalMilestoneAt;
                            const label = m.to === 'OPEN' && c.status === 'SUSPENDED' ? meta.resume : meta.label;
                            return (
                              <button
                                key={m.to}
                                type="button"
                                disabled={blocked}
                                title={blocked ? 'The organizer has not marked the final milestone yet.' : undefined}
                                onClick={() => {
                                  setDone(null);
                                  setMove({ c, to: m.to, commentRequired: m.commentRequired });
                                }}
                                className={`btn btn-sm ${meta.tone === 'brass' ? 'btn-brass' : 'btn-line'} ${meta.tone === 'danger' ? 'border-loss text-loss [background-image:linear-gradient(var(--color-loss),var(--color-loss))]' : ''}`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <SettingsCard />

      <MoveDialog
        move={move}
        onClose={() => setMove(null)}
        onDone={(text) => {
          setMove(null);
          setDone(text);
          qc.invalidateQueries({ queryKey: ['admin-campaigns'] });
          qc.invalidateQueries({ queryKey: ['campaigns'] });
          qc.invalidateQueries({ queryKey: ['campaign'] });
          qc.invalidateQueries({ queryKey: ['admin-campaign-counts'] });
        }}
      />
    </PageShell>
  );
}
