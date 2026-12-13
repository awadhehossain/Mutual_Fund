import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatDayMonth, formatMonthYear, formatNav, formatPct, monthStartTicks } from '../../../lib/format';
import { GLOSSARY } from '../../../lib/strings';
import { useNavHistory } from '../hooks/useFundsQueries';
import { ErrorState, GlossaryTerm, SkeletonBlock } from './Bits';
import { EASE, Segmented } from '../../../components/Motion';

export const NAV_RANGES = ['1M', '3M', '6M', '1Y', 'ALL'];
const RANGE_LABEL = { ALL: 'All' };
const SHORT_RANGES = ['1M', '3M'];

function ChartTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const p = payload[0].payload;
  return (
    <div className="max-w-64 rounded-lg bg-deep px-3 py-2 text-sm text-paper shadow-xl">
      <div className="text-xs text-mint">{formatDate(p.navDate)}</div>
      <div className="num font-semibold">Market NAV Tk {formatNav(p.navValue)}</div>
      {p.navAtCost && <div className="num text-xs text-mint">Cost NAV Tk {formatNav(p.navAtCost)}</div>}
      {p.source && <div className="mt-1 text-xs text-brass-2">{p.source}</div>}
    </div>
  );
}

/** One sentence that says what the chart shows, for everyone (and screen readers). */
export function navSummary(points) {
  if (!points || points.length < 2) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const change = (Number(last.navValue) / Number(first.navValue) - 1) * 100;
  return `${points.length} published NAVs from ${formatDate(first.navDate)} to ${formatDate(last.navDate)}. Market NAV moved from Tk ${formatNav(first.navValue)} to Tk ${formatNav(last.navValue)} (${formatPct(change)}).`;
}

/** NAV line with a dot on every published value: the data is weekly or monthly, and the dots show it. */
export default function NavChart({ fundId, defaultRange = 'ALL' }) {
  const [range, setRange] = useState(defaultRange);
  const [showTable, setShowTable] = useState(false);
  const { data, isLoading, isError, error, refetch, isFetching } = useNavHistory(fundId, range);

  const points = (data?.points ?? []).map((p) => ({ ...p, nav: Number(p.navValue), cost: p.navAtCost ? Number(p.navAtCost) : null }));
  const summary = navSummary(points);
  const shortRange = SHORT_RANGES.includes(range) || (points.length > 1 && Date.parse(points.at(-1).navDate) - Date.parse(points[0].navDate) < 70 * 864e5);
  const tickFormatter = shortRange ? formatDayMonth : formatMonthYear;
  const ticks = shortRange ? undefined : monthStartTicks(points.map((p) => p.navDate), 7);
  const rising = points.length > 1 && points.at(-1).nav >= points[0].nav;
  const stroke = rising ? 'var(--color-gain)' : 'var(--color-loss)';
  const hasCost = points.some((p) => p.cost !== null);

  return (
    <section aria-labelledby="nav-heading" className="cert p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="nav-heading" className="mr-auto text-2xl">
          <GlossaryTerm text={GLOSSARY.nav}>NAV history</GlossaryTerm>
        </h2>
        <Segmented
          ariaLabel="Chart period"
          layoutId="range-pill"
          value={range}
          onChange={setRange}
          options={NAV_RANGES.map((r) => ({ value: r, label: RANGE_LABEL[r] || r }))}
        />
      </div>

      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-5 rounded" style={{ background: stroke }} /> Market NAV (charted)
        </span>
        {hasCost && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0 w-5 border-t-2 border-dashed border-brass-ink" /> NAV at cost
          </span>
        )}
      </div>

      <div className="relative mt-4 h-72" aria-hidden={showTable ? 'true' : undefined}>
        {isLoading ? (
          <SkeletonBlock className="h-full w-full" />
        ) : isError ? (
          <ErrorState error={error} onRetry={() => refetch()} title="NAV history could not be loaded" />
        ) : points.length < 2 ? (
          <div className="grid h-full place-items-center rounded-lg bg-paper-2/60 px-6 text-center text-sm text-muted">
            {points.length === 1
              ? `Only one published NAV in this period (Tk ${formatNav(points[0].navValue)} on ${formatDate(points[0].navDate)}). Try a longer period.`
              : 'No published NAV in this period. Try a longer period.'}
          </div>
        ) : (
          <motion.div
            key={`${data?.range}-${points.length}`}
            initial={{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
            animate={{ opacity: isFetching ? 0.5 : 1, clipPath: 'inset(0 0% 0 0)' }}
            transition={{ duration: 0.8, ease: EASE }}
            className="h-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="#c9d6cc" strokeDasharray="2 4" vertical={false} />
                <XAxis
                  dataKey="navDate"
                  ticks={ticks}
                  tickFormatter={tickFormatter}
                  tick={{ fill: '#55685f', fontSize: 12 }}
                  tickLine={false}
                  axisLine={{ stroke: '#c9d6cc' }}
                  minTickGap={24}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tickFormatter={(v) => formatNav(v)}
                  tick={{ fill: '#55685f', fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: '#1b5e4b', strokeDasharray: '3 3' }} />
                {hasCost && (
                  <Line type="linear" dataKey="cost" stroke="#85600f" strokeWidth={1.4} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls />
                )}
                <Line
                  type="linear"
                  dataKey="nav"
                  stroke={stroke}
                  strokeWidth={2.2}
                  dot={{ r: 3.2, fill: '#fbfcf9', stroke, strokeWidth: 1.6 }}
                  activeDot={{ r: 5.5, fill: stroke, stroke: '#fbfcf9', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </motion.div>
        )}
      </div>

      {summary && <p className="mt-4 text-sm text-muted">{summary}</p>}

      {points.length > 0 && (
        <div className="mt-4">
          <button type="button" className="btn btn-line btn-sm" aria-expanded={showTable} onClick={() => setShowTable((v) => !v)}>
            {showTable ? 'Hide' : 'Show'} every NAV with its source
          </button>
          <AnimatePresence initial={false}>
            {showTable && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.35, ease: EASE }}
                className="overflow-hidden"
              >
                <div className="mt-4 max-h-96 overflow-auto rounded-lg border border-line">
                  <table className="w-full min-w-[34rem] text-sm">
                    <caption className="sr-only">Published NAV values and their sources</caption>
                    <thead className="sticky top-0 bg-paper-2 text-left text-xs text-muted">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-semibold">Date</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Market NAV</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Cost NAV</th>
                        <th scope="col" className="px-3 py-2 font-semibold">Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...points].reverse().map((p) => (
                        <tr key={p.navDate} className="border-t border-line/70">
                          <th scope="row" className="px-3 py-2 text-left font-normal whitespace-nowrap">{formatDate(p.navDate)}</th>
                          <td className="num px-3 py-2 text-right font-semibold">{formatNav(p.navValue)}</td>
                          <td className="num px-3 py-2 text-right text-muted">{p.navAtCost ? formatNav(p.navAtCost) : '–'}</td>
                          <td className="px-3 py-2 text-muted">{p.source || '–'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </section>
  );
}
