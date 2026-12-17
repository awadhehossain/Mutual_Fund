import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Link, useSearchParams } from 'react-router';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FUND_TYPE_LABEL, formatCrore, formatDate, formatDayMonth, formatMoney, formatMonthYear, formatNav, formatPct, monthStartTicks } from '../../../lib/format';
import { DISCLAIMER, GLOSSARY } from '../../../lib/strings';
import { ErrorState, GlossaryTerm, MetricValue, NotAvailable, ReturnValue, SkeletonBlock } from '../components/Bits';
import { Rosette } from '../../../components/Guilloche';
import { EASE, PageShell } from '../../../components/Motion';
import { MAX_COMPARE, useCompareSelection } from '../context/CompareContext';
import { useCompare, useFunds } from '../hooks/useFundsQueries';

export const SERIES_COLORS = ['#1b5e4b', '#b07d12', '#3b5ba5', '#9c3a5c'];

export function parseIds(raw) {
  const seen = new Set();
  return String(raw || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0 && !seen.has(n) && seen.add(n))
    .slice(0, MAX_COMPARE);
}

/** Marks the highest and lowest value in a row, without calling either one "better". */
function extremes(values) {
  const nums = values.map((v) => (v === null || v === undefined ? null : Number(v)));
  const present = nums.filter((n) => n !== null && !Number.isNaN(n));
  if (present.length < 2) return {};
  const max = Math.max(...present);
  const min = Math.min(...present);
  if (max === min) return {};
  return { max, min, nums };
}

function ExtremeTag({ kind }) {
  return <span className="ml-1.5 inline-block rounded-md bg-paper-2 px-1.5 py-0.5 align-middle text-[11px] font-semibold text-muted">{kind}</span>;
}

function ChartTooltip({ active, payload, label, funds }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-lg bg-deep px-3 py-2 text-sm text-paper shadow-xl">
      <div className="mb-1 text-xs text-mint">{formatDate(label)}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
          <span className="max-w-[12rem] truncate">{funds.find((f) => String(f.id) === String(p.dataKey))?.name}</span>
          <span className="num ml-auto pl-3 font-semibold">{Number(p.value).toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
}

function CompareChart({ funds, chart, period }) {
  const reduceMotion = useReducedMotion();
  const last = chart[chart.length - 1] || {};
  const summary = funds
    .map((f) => (last[String(f.id)] !== undefined ? `${f.name} ${Number(last[String(f.id)]).toFixed(1)}` : null))
    .filter(Boolean)
    .join('; ');
  const thin = funds.filter((f) => chart.filter((r) => r[String(f.id)] !== undefined).length < 2);
  return (
    <section aria-labelledby="cmp-chart-heading" className="cert p-5 sm:p-6">
      <h2 id="cmp-chart-heading" className="text-2xl">
        <GlossaryTerm text={GLOSSARY.rebased}>Growth of 100</GlossaryTerm>
      </h2>
      <p className="mt-1 text-sm text-muted">Each fund starts at 100 on {formatDate(period.from)}. Dots are published NAVs.</p>
      <motion.div
        className="mt-4 h-80"
        initial={reduceMotion ? false : { clipPath: 'inset(0 100% 0 0)' }}
        animate={{ clipPath: 'inset(0 0% 0 0)' }}
        transition={{ duration: 1, ease: EASE }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chart} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#c9d6cc" strokeDasharray="2 4" vertical={false} />
            <XAxis dataKey="navDate" ticks={period.days < 70 ? undefined : monthStartTicks(chart.map((r) => r.navDate))} interval={period.days < 70 ? 'preserveStartEnd' : 0} tickFormatter={period.days < 70 ? formatDayMonth : formatMonthYear} tick={{ fill: '#55685f', fontSize: 12 }} axisLine={{ stroke: '#c9d6cc' }} tickLine={false} />
            <YAxis domain={['auto', 'auto']} width={44} tick={{ fill: '#55685f', fontSize: 12 }} axisLine={false} tickLine={false} />
            <Tooltip content={<ChartTooltip funds={funds} />} cursor={{ stroke: '#1b5e4b', strokeDasharray: '3 3' }} />
            <Legend iconType="circle" formatter={(key) => <span className="text-ink">{funds.find((f) => String(f.id) === String(key))?.name ?? key}</span>} wrapperStyle={{ fontSize: 13, paddingTop: 8 }} />
            {funds.map((f, i) => (
              <Line
                key={f.id}
                type="linear"
                dataKey={String(f.id)}
                stroke={SERIES_COLORS[i]}
                strokeWidth={2.2}
                dot={{ r: 2.8, fill: '#fbfcf9', stroke: SERIES_COLORS[i], strokeWidth: 1.5 }}
                activeDot={{ r: 5, strokeWidth: 2, stroke: '#fbfcf9' }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </motion.div>
      <p className="mt-3 text-sm text-muted">
        By {formatDate(period.to)}: {summary}.
      </p>
      {thin.length > 0 && (
        <p className="mt-2 text-sm text-brass-ink">
          No line for {thin.map((f) => f.name).join(', ')}: fewer than 2 published NAVs fall inside this shared period.
        </p>
      )}
    </section>
  );
}

function periodReturn(f, key) {
  const p = (f.metrics.periods || []).find((x) => x.key === key);
  return p ? { value: p.returnPct, reason: p.reason } : { value: null, reason: f.metrics.reasons?.totalReturn };
}

function buildRows(period) {
  const days = period ? period.days : 0;
  return [
    { group: 'Profile' },
    { label: 'DSE trading code', render: (f) => f.tradingCode || <span className="text-muted">Not listed</span> },
    { label: 'Asset manager', render: (f) => f.amcName },
    { label: 'Category', render: (f) => f.category },
    { label: 'Fund type', render: (f) => FUND_TYPE_LABEL[f.fundType] },
    { group: 'Latest NAV' },
    {
      label: <GlossaryTerm text={GLOSSARY.navMarket}>NAV per unit (Tk)</GlossaryTerm>,
      value: (f) => f.latestNav,
      render: (f) => (
        <>
          <MetricValue value={f.latestNav} reason="NO_NAV_DATA" format={formatNav} className="font-semibold" />
          {f.latestNavDate && <div className="text-xs text-muted">as of {formatDate(f.latestNavDate)}</div>}
        </>
      ),
      noExtremes: true,
    },
    { group: 'Returns over the shared period' },
    { label: `Change over ${days} days`, value: (f) => f.metrics.totalReturnPct, render: (f) => <ReturnValue value={f.metrics.totalReturnPct} reason={f.metrics.reasons?.totalReturn} /> },
    {
      label: <GlossaryTerm text={GLOSSARY.annualized}>Per year</GlossaryTerm>,
      value: (f) => f.metrics.annualizedReturnPct,
      render: (f) => <ReturnValue value={f.metrics.annualizedReturnPct} reason={f.metrics.reasons?.annualizedReturn || 'INSUFFICIENT_HISTORY'} />,
    },
    ...['1M', '3M', '6M', '1Y'].map((key) => ({
      label: { '1M': 'Last 1 month', '3M': 'Last 3 months', '6M': 'Last 6 months', '1Y': 'Last 1 year' }[key],
      value: (f) => periodReturn(f, key).value,
      render: (f) => {
        const r = periodReturn(f, key);
        return <ReturnValue value={r.value} reason={r.reason} />;
      },
    })),
    { group: 'Risk over the shared period' },
    {
      label: <GlossaryTerm text={GLOSSARY.volatility}>Volatility, per year</GlossaryTerm>,
      value: (f) => f.metrics.volatilityPct,
      render: (f) => <MetricValue value={f.metrics.volatilityPct} reason={f.metrics.reasons?.volatility} format={(v) => formatPct(v, { sign: false })} />,
    },
    {
      label: <GlossaryTerm text={GLOSSARY.maxDrawdown}>Largest fall</GlossaryTerm>,
      value: (f) => f.metrics.maxDrawdownPct,
      extremeLabels: { max: 'Smallest fall', min: 'Largest fall' },
      render: (f) => <MetricValue value={f.metrics.maxDrawdownPct} reason={f.metrics.reasons?.maxDrawdown} format={(v) => formatPct(v)} />,
    },
    { group: 'Costs and size' },
    {
      label: <GlossaryTerm text={GLOSSARY.expenseRatio}>Expense ratio</GlossaryTerm>,
      value: (f) => f.expenseRatioPct,
      render: (f) => <MetricValue value={f.expenseRatioPct} reason="NOT_DISCLOSED" format={(v) => formatPct(v, { sign: false })} />,
    },
    {
      label: <GlossaryTerm text={GLOSSARY.aum}>Net assets</GlossaryTerm>,
      value: (f) => f.aumBdt,
      render: (f) => (
        <>
          <MetricValue value={f.aumBdt} reason="NOT_DISCLOSED" format={formatCrore} />
          {f.aumAsOf && <div className="text-xs text-muted">as of {formatDate(f.aumAsOf)}</div>}
        </>
      ),
    },
    { label: 'Minimum investment', value: (f) => f.minInvestmentBdt, render: (f) => <MetricValue value={f.minInvestmentBdt} reason="NOT_DISCLOSED" format={formatMoney} />, noExtremes: true },
    {
      label: <GlossaryTerm text={GLOSSARY.transparency}>Transparency score</GlossaryTerm>,
      value: (f) => f.transparencyScore,
      render: (f) => (
        <Link to="/methodology" className="num font-semibold hover:underline">
          {f.transparencyScore}/100
        </Link>
      ),
    },
  ];
}

function CompareTable({ funds, period, onRemove }) {
  const rows = buildRows(period);
  return (
    <div className="cert overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] table-fixed text-sm">
          <caption className="sr-only">Side-by-side comparison of the selected funds</caption>
          <colgroup>
            <col className="w-48" />
            {funds.map((f) => <col key={f.id} />)}
          </colgroup>
          <thead>
            <tr className="border-b border-line align-top">
              <th scope="col" className="p-4 text-left text-xs font-medium text-muted">Fund</th>
              <AnimatePresence initial={false}>
                {funds.map((f, i) => (
                  <motion.th
                    key={f.id}
                    scope="col"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.3, ease: EASE, delay: i * 0.05 }}
                    className="p-4 text-left font-normal"
                  >
                    <div className="mb-2.5 h-1.5 w-12 rounded-full" style={{ background: SERIES_COLORS[i] }} aria-hidden="true" />
                    <Link to={`/funds/${f.id}`} className="link leading-snug">{f.name}</Link>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {f.tradingCode && <span className="chip chip-code">{f.tradingCode}</span>}
                      <button
                        type="button"
                        onClick={() => onRemove(f.id)}
                        className="rounded-full px-2 py-0.5 text-xs text-muted transition hover:bg-loss/10 hover:text-loss"
                        aria-label={`Remove ${f.name} from comparison`}
                      >
                        Remove
                      </button>
                    </div>
                  </motion.th>
                ))}
              </AnimatePresence>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              if (row.group) {
                return (
                  <tr key={row.group} className="bg-paper-2/80">
                    <th colSpan={funds.length + 1} scope="colgroup" className="px-4 py-2 text-left font-display text-base text-ink">
                      {row.group}
                    </th>
                  </tr>
                );
              }
              const ex = row.value && !row.noExtremes ? extremes(funds.map(row.value)) : {};
              return (
                <tr key={idx} className="border-t border-line/60 align-top transition-colors hover:bg-paper-2/40">
                  <th scope="row" className="p-4 text-left font-semibold text-muted">{row.label}</th>
                  {funds.map((f, i) => (
                    <td key={f.id} className="p-4">
                      {row.render(f)}
                      {ex.nums && ex.nums[i] === ex.max && <ExtremeTag kind={row.extremeLabels?.max ?? 'Highest'} />}
                      {ex.nums && ex.nums[i] === ex.min && <ExtremeTag kind={row.extremeLabels?.min ?? 'Lowest'} />}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AddFund({ ids, onAdd }) {
  const { data } = useFunds({ limit: 50, sort: 'name', order: 'asc' });
  const options = (data?.data ?? []).filter((f) => !ids.includes(f.id));
  const [value, setValue] = useState('');
  if (ids.length >= MAX_COMPARE) {
    return <p className="rounded-lg bg-paper-2 px-4 py-2 text-sm text-muted">You are comparing the maximum of {MAX_COMPARE} funds.</p>;
  }
  return (
    <form
      className="cert flex w-full min-w-0 items-center gap-2 p-2 pl-4 sm:w-auto"
      onSubmit={(e) => {
        e.preventDefault();
        if (value) onAdd(Number(value));
        setValue('');
      }}
    >
      <label htmlFor="add-fund" className="text-sm font-semibold text-muted">Add a fund</label>
      <select id="add-fund" className="field h-10 min-h-0 w-auto min-w-0 max-w-[22rem] flex-1 cursor-pointer py-1.5 sm:min-w-[15rem]" value={value} onChange={(e) => setValue(e.target.value)}>
        <option value="">Choose a fund…</option>
        {options.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      <button type="submit" className="btn btn-brass btn-sm" disabled={!value}>Add</button>
    </form>
  );
}

export default function FundComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const ids = useMemo(() => parseIds(searchParams.get('ids')), [searchParams]);
  const query = useCompare(ids);
  const { replaceAll } = useCompareSelection();

  // Keep the compare tray in step with what is on this page.
  useEffect(() => {
    if (query.data?.funds) replaceAll(query.data.funds);
  }, [query.data, replaceAll]);

  const setIds = (next) => {
    const sp = new URLSearchParams(searchParams);
    if (next.length) sp.set('ids', next.join(','));
    else sp.delete('ids');
    setSearchParams(sp);
  };

  return (
    <PageShell className="wrap pb-28 pt-6 sm:pt-8">
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-sm">
        <Link to="/funds" className="link">
          Mutual funds
        </Link>
        <span aria-hidden="true" className="text-muted">/</span>
        <span className="text-muted" aria-current="page">Compare</span>
      </nav>

      <header className="relative mb-8 flex flex-wrap items-end justify-between gap-5">
        <div className="max-w-2xl">
          <h1 className="text-4xl sm:text-5xl">Compare funds</h1>
          <p className="mt-3 text-lg text-ink/80">
            Up to {MAX_COMPARE} funds side by side. Changes and risk use only the dates every selected fund has a published NAV for.
          </p>
        </div>
        <AddFund ids={ids} onAdd={(id) => setIds([...ids, id])} />
      </header>

      {ids.length < 2 ? (
        <div className="cert flex flex-col items-center p-10 text-center">
          <Rosette size={96} />
          <p className="mt-4 font-display text-2xl">Pick at least 2 funds to compare</p>
          <p className="mt-1 text-sm text-muted">Press &ldquo;Compare&rdquo; on any fund card, or add one with the menu above.</p>
          <Link to="/funds" className="btn btn-brass mt-6">Browse funds</Link>
        </div>
      ) : query.isLoading ? (
        <div className="space-y-4" aria-busy="true">
          <SkeletonBlock className="h-14" />
          <SkeletonBlock className="h-80" />
          <SkeletonBlock className="h-96" />
        </div>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} title="The comparison could not be loaded" />
      ) : (
        <motion.div className="space-y-6" animate={{ opacity: query.isFetching ? 0.6 : 1 }} transition={{ duration: 0.2 }}>
          <div className="cert flex items-start gap-3 px-5 py-4 text-sm text-ink" role="status">
            <span aria-hidden="true" className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-note text-paper">
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="2.5" y="3.5" width="11" height="10" rx="2" /><path d="M2.5 7h11M5.5 2v3M10.5 2v3" /></svg>
            </span>
            <span>
              {query.data.period ? (
                <>
                  Compared over <strong>{formatDate(query.data.period.from)}</strong> to <strong>{formatDate(query.data.period.to)}</strong>{' '}
                  (<span className="num">{query.data.period.days}</span> days), the period all selected funds have in common. Price change only, dividends not included.
                  {query.data.period.days < 60 && query.data.funds.some((f) => f.fundType === 'OPEN_END') && (
                    <span className="mt-1 block text-brass-ink">
                      The open-end funds have only about two weeks of published NAVs in the sources, which keeps the shared period short.
                    </span>
                  )}
                </>
              ) : (
                <NotAvailable reason={query.data.reason} />
              )}
            </span>
          </div>
          {query.data.period && query.data.chart.length > 1 && (
            <CompareChart key={ids.join(',')} funds={query.data.funds} chart={query.data.chart} period={query.data.period} />
          )}
          <CompareTable funds={query.data.funds} period={query.data.period} onRemove={(id) => setIds(ids.filter((x) => x !== id))} />
        </motion.div>
      )}

      <p className="mt-10 text-xs text-muted">{DISCLAIMER}</p>
    </PageShell>
  );
}
