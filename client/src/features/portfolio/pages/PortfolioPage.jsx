import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageShell } from '../../../components/Motion';
import { Rosette, WaveBand } from '../../../components/Guilloche';
import { Alert, Spinner, StatusBadge } from '../../../components/ui';
import { formatDate, formatMoney, formatMonthYear, formatNav, formatPct, monthStartTicks, FUND_TYPE_LABEL } from '../../../lib/format';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import { ProgressStrip } from '../../crowdfunding/components/CampaignBits';
import PortfolioNav from '../components/PortfolioNav';
import { SimulatedBadge, WithdrawDialog } from '../components/RequestDialogs';
import * as api from '../portfolioApi';
import { askUrl } from '../../assistant/assistantApi';

const gainTone = (v) => (v === null || v === undefined ? 'text-muted' : Number(v) > 0 ? 'text-gain' : Number(v) < 0 ? 'text-loss' : 'text-ink');
const signedMoney = (v) => (v === null || v === undefined ? 'Not available' : `${Number(v) > 0 ? '+' : Number(v) < 0 ? '−' : ''}${formatMoney(Math.abs(Number(v)))}`);

function ReportButtons() {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const get = async (format) => {
    setBusy(format);
    setError(null);
    try {
      await api.downloadReport(format);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn btn-line btn-sm" onClick={() => get('pdf')} disabled={Boolean(busy)}>
        {busy === 'pdf' && <Spinner />} Download report (PDF)
      </button>
      <button type="button" className="btn btn-line btn-sm" onClick={() => get('csv')} disabled={Boolean(busy)}>
        {busy === 'csv' && <Spinner />} CSV
      </button>
      {error && (
        <span className="text-sm text-loss" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

function ValueTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg bg-deep px-3 py-2 text-sm text-paper shadow-xl">
      <div className="text-xs text-mint">{formatDate(p.date)}</div>
      <div className="num font-semibold">Value at NAV {formatMoney(p.value)}</div>
      <div className="num text-xs text-brass-2">Invested {formatMoney(p.cost)}</div>
    </div>
  );
}

function ValueChart() {
  const q = useQuery({ queryKey: ['portfolio-history'], queryFn: ({ signal }) => api.getHistory({ signal }) });
  if (q.isLoading) return <SkeletonBlock className="h-64" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} title="The value history could not be loaded" />;
  const points = q.data.valueSeries.map((p) => ({ date: p.date, value: Number(p.valueBdt), cost: Number(p.costBdt) }));
  if (points.length < 2) return <p className="rounded-lg bg-paper-2/60 p-6 text-center text-sm text-muted">The chart appears once you have more than one dated value.</p>;
  const ticks = monthStartTicks(points.map((p) => p.date), 6);
  const last = points[points.length - 1];
  return (
    <figure>
      <div className="h-64" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#c9d6cc" strokeDasharray="2 4" vertical={false} />
            <XAxis dataKey="date" ticks={ticks} tickFormatter={formatMonthYear} tick={{ fill: '#55685f', fontSize: 12 }} tickLine={false} axisLine={{ stroke: '#c9d6cc' }} minTickGap={24} />
            <YAxis tickFormatter={(v) => `${Math.round(v / 1000)}k`} tick={{ fill: '#55685f', fontSize: 12 }} tickLine={false} axisLine={false} width={44} domain={['auto', 'auto']} />
            <Tooltip content={<ValueTooltip />} cursor={{ stroke: '#1b5e4b', strokeDasharray: '3 3' }} />
            <Line type="stepAfter" dataKey="cost" stroke="#85600f" strokeWidth={1.4} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            <Line type="linear" dataKey="value" stroke="#1b5e4b" strokeWidth={2.2} dot={false} activeDot={{ r: 5, fill: '#1b5e4b', stroke: '#fbfcf9', strokeWidth: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-5 rounded bg-note" /> Simulated value at NAV
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0 w-5 border-t-2 border-dashed border-brass-ink" /> Amount still invested
        </span>
      </div>
      <figcaption className="mt-2 text-sm text-muted">
        From {formatDate(points[0].date)} to {formatDate(last.date)}: value {formatMoney(last.value)} against {formatMoney(last.cost)} still invested. Rebuilt from your approved
        requests and each fund&rsquo;s published NAVs; dividends are not included.
      </figcaption>
    </figure>
  );
}

function FundsSection({ f }) {
  const [withdraw, setWithdraw] = useState(null);
  const t = f.totals;
  return (
    <section aria-labelledby="funds-heading">
      <div className="cert-deep overflow-hidden">
        <WaveBand className="block h-3 w-full opacity-80" />
        <Rosette size={340} tone="deep" spin className="pointer-events-none absolute -right-28 -top-32 opacity-25" />
        <div className="relative p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="funds-heading" className="text-2xl text-[#f3ead0] sm:text-3xl">
              Mutual fund holdings
            </h2>
            <SimulatedBadge />
          </div>
          {f.holdings.length === 0 ? (
            <p className="mt-4 max-w-xl text-mint">
              No holdings yet. Open a fund and press <strong className="text-[#f3ead0]">Simulate investment</strong>; once an administrator approves the request, the units appear here.
            </p>
          ) : (
            <dl className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
              <div>
                <dt className="text-sm text-mint">Value at latest NAV</dt>
                <dd className="num mt-1 whitespace-nowrap font-display text-4xl leading-none text-[#f3ead0] xl:text-5xl">{formatMoney(t.valueBdt)}</dd>
              </div>
              <div>
                <dt className="text-sm text-mint">Still invested (cost)</dt>
                <dd className="num mt-1 font-display text-2xl text-[#f3ead0]">{formatMoney(t.costBdt)}</dd>
              </div>
              <div>
                <dt className="text-sm text-mint">Change at NAV</dt>
                <dd className={`num mt-1 font-display text-2xl ${Number(t.gainBdt) >= 0 ? 'text-[#9be3b4]' : 'text-[#ffb4a8]'}`}>
                  {signedMoney(t.gainBdt)} <span className="text-base">({formatPct(t.gainPct) ?? '–'})</span>
                </dd>
              </div>
              <div>
                <dt className="text-sm text-mint">Realized by withdrawals</dt>
                <dd className="num mt-1 font-display text-2xl text-[#f3ead0]">{signedMoney(t.realizedGainBdt)}</dd>
              </div>
            </dl>
          )}
          <p className="mt-5 max-w-3xl text-xs text-mint">Not cash and not a real holding: simulated units valued at each fund&rsquo;s latest published NAV. Price change only; dividends are left out.</p>
        </div>
      </div>

      {f.holdings.length > 0 && (
        <>
          <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <div className="cert p-5 sm:p-6">
              <h3 className="text-xl">Value over time</h3>
              <div className="mt-4">
                <ValueChart />
              </div>
            </div>
            <div className="cert p-5 sm:p-6">
              <h3 className="text-xl">By category</h3>
              <ul className="mt-4 space-y-4">
                {f.allocationByCategory.map((a) => (
                  <li key={a.category}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="font-semibold">{a.category}</span>
                      <span className="num flex gap-3">
                        <span className="text-muted">{formatMoney(a.valueBdt)}</span>
                        <span className="w-12 text-right font-semibold">{a.pct.toFixed(1)}%</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-paper-2">
                      <div className="h-full rounded-full bg-note" style={{ width: `${a.pct}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-muted">Shares of the fund holdings only; crowdfunding is not included.</p>
            </div>
          </div>

          <div className="cert mt-6 overflow-x-auto">
            <table className="w-full min-w-[56rem] text-sm">
              <caption className="sr-only">Your simulated fund holdings</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Fund</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Units</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Average cost</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Latest NAV</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Value at NAV</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Change</th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {f.holdings.map((h) => (
                  <tr key={h.fundId} className="border-b border-line/70 last:border-0">
                    <td className="px-4 py-3">
                      <Link to={`/funds/${h.fundId}`} className="link font-semibold">
                        {h.fundName}
                      </Link>
                      <span className="block text-xs text-muted">
                        {h.category}, {FUND_TYPE_LABEL[h.fundType]}
                        {h.dataProvenance === 'SAMPLE' ? ', sample data' : ''}
                      </span>
                    </td>
                    <td className="num px-3 py-3 text-right">{Number(h.units).toLocaleString('en-US', { minimumFractionDigits: 6 })}</td>
                    <td className="num px-3 py-3 text-right">Tk {formatNav(h.averageCostPerUnit, 4)}</td>
                    <td className="num px-3 py-3 text-right">
                      {h.latestNav ? `Tk ${formatNav(h.latestNav, 4)}` : 'Not available'}
                      <span className="block text-xs text-muted">{formatDate(h.latestNavDate)}</span>
                    </td>
                    <td className="num px-3 py-3 text-right font-semibold">
                      {h.valueBdt ? formatMoney(h.valueBdt) : 'Not available'}
                      <span className="block text-xs font-normal text-muted">{h.weightPct !== null ? `${h.weightPct.toFixed(1)}% of funds` : ''}</span>
                    </td>
                    <td className={`num px-3 py-3 text-right ${gainTone(h.gainBdt)}`}>
                      {signedMoney(h.gainBdt)}
                      <span className="block text-xs">{formatPct(h.gainPct) ?? ''}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" className="btn btn-line btn-sm" onClick={() => setWithdraw(h)}>
                        Withdraw<span className="sr-only"> from {h.fundName}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {withdraw && <WithdrawDialog holding={withdraw} onClose={() => setWithdraw(null)} />}
    </section>
  );
}

function CrowdfundingSection({ c }) {
  return (
    <section aria-labelledby="cf-heading" className="cert mt-12 p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="cf-heading" className="text-2xl sm:text-3xl">
          Crowdfunding participation
        </h2>
        <SimulatedBadge />
      </div>
      <p className="mt-2 max-w-3xl text-sm text-ink/75">
        Simulated contributions to approved campaigns. They are shown on their own and never added to your fund holdings: a contribution is not a unit with a NAV.
      </p>
      {c.items.length === 0 ? (
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <p className="text-muted">No contributions yet.</p>
          <Link to="/campaigns" className="btn btn-line btn-sm">
            Browse open campaigns
          </Link>
        </div>
      ) : (
        <>
          <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4">
            <div>
              <dt className="text-sm text-muted">Contributed</dt>
              <dd className="num font-display text-4xl">{formatMoney(c.totals.contributedBdt)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Campaigns</dt>
              <dd className="num font-display text-4xl">{c.totals.campaigns}</dd>
            </div>
            {c.byStatus.length > 0 && (
              <div>
                <dt className="text-sm text-muted">By campaign status</dt>
                <dd className="mt-2 flex flex-wrap gap-2">
                  {c.byStatus.map((s) => (
                    <span key={s.status} className="inline-flex items-center gap-1.5 text-sm">
                      <StatusBadge status={s.status} />
                      <span className="num">{formatMoney(s.amountBdt)}</span>
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>
          <ul className="mt-6 divide-y divide-line/70 border-t border-line">
            {c.items.map((x) => (
              <li key={x.campaignId} className="grid gap-3 py-4 sm:grid-cols-[1.5fr_1fr_auto] sm:items-center">
                <div className="min-w-0">
                  <Link to={`/campaigns/${x.campaignId}`} className="link font-semibold">
                    {x.title}
                  </Link>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <StatusBadge status={x.status} />
                    {x.categoryName}
                    {x.reversedBdt !== '0.00' && <span>Reversed {formatMoney(x.reversedBdt)}</span>}
                  </span>
                </div>
                <div>
                  {x.progressPct !== null && <ProgressStrip pct={Math.min(100, x.progressPct)} label={`Campaign at ${x.progressPct}% of its target`} />}
                  <span className="num mt-1 block text-xs text-muted">Campaign at {x.progressPct ?? '–'}% of target</span>
                </div>
                <div className="num text-right">
                  <span className="font-display text-xl">{formatMoney(x.contributedBdt)}</span>
                  <span className="block text-xs text-muted">
                    {x.contributions} contribution{x.contributions === 1 ? '' : 's'}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export default function PortfolioPage() {
  const q = useQuery({ queryKey: ['portfolio'], queryFn: ({ signal }) => api.getPortfolio({ signal }) });
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <PortfolioNav />
      <div className="flex flex-wrap items-end gap-4">
        <div className="mr-auto">
          <h1 className="text-4xl sm:text-5xl">Your portfolio</h1>
          <p className="mt-3 max-w-2xl text-ink/75">Everything here is simulated. Fund holdings and crowdfunding contributions are kept apart and never added together.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={askUrl({ type: 'PORTFOLIO' })} className="btn btn-line btn-sm">
            Explain my portfolio
          </Link>
          <ReportButtons />
        </div>
      </div>
      {q.data && q.data.pending.investmentRequests + q.data.pending.withdrawalRequests > 0 && (
        <Alert tone="info" className="mt-6">
          {q.data.pending.investmentRequests > 0 && `${q.data.pending.investmentRequests} investment request${q.data.pending.investmentRequests === 1 ? '' : 's'} (${formatMoney(q.data.pending.pendingInvestmentBdt)})`}
          {q.data.pending.investmentRequests > 0 && q.data.pending.withdrawalRequests > 0 && ' and '}
          {q.data.pending.withdrawalRequests > 0 && `${q.data.pending.withdrawalRequests} withdrawal request${q.data.pending.withdrawalRequests === 1 ? '' : 's'}`} waiting for review, not counted below.{' '}
          <Link to="/portfolio/requests" className="font-semibold underline">
            See requests
          </Link>
        </Alert>
      )}
      <div className="mt-8">
        {q.isLoading ? (
          <SkeletonBlock className="h-80" />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Your portfolio could not be loaded" />
        ) : (
          <>
            <FundsSection f={q.data.funds} />
            <CrowdfundingSection c={q.data.crowdfunding} />
          </>
        )}
      </div>
    </PageShell>
  );
}
