import { motion } from 'motion/react';
import { Link } from 'react-router';
import { formatCrore, formatDate, formatNav } from '../../../lib/format';
import { GLOSSARY } from '../../../lib/strings';
import { useNavHistory } from '../hooks/useFundsQueries';
import { FundTypeChip, GlossaryTerm, MetricValue, ReturnValue, SkeletonBlock, SourceLine, Sparkline } from './Bits';
import { CompareButton } from './CompareControls';
import WatchButton from '../../watchlist/WatchButton';
import { Rosette } from '../../../components/Guilloche';
import { EASE } from '../../../components/Motion';

/** The source of the latest NAV, read from the fund's published NAV list. */
function useLatestSource(fundId) {
  const nav = useNavHistory(fundId, 'ALL');
  const points = nav.data?.points ?? [];
  return { points, source: points.length ? points[points.length - 1].source : null, isLoading: nav.isLoading };
}

/**
 * A fund as a unit certificate: framed card, rosette watermark, the latest published NAV with its
 * date and source, the 1-year change, and a sparkline of every published NAV.
 */
export function FundCard({ fund, index = 0 }) {
  const { points, source, isLoading } = useLatestSource(fund.id);
  return (
    <motion.article
      layout="position"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE, delay: Math.min(index, 8) * 0.04 }}
      className="cert group flex flex-col overflow-hidden p-5 transition-[border-color,transform] duration-300 hover:-translate-y-0.5 hover:border-note/60"
      aria-labelledby={`fund-${fund.id}-name`}
    >
      <Rosette
        size={150}
        preset="small"
        strokeWidth={0.5}
        className="pointer-events-none absolute -right-14 -top-14 opacity-25 transition-transform duration-700 ease-out group-hover:rotate-45"
      />
      <div className="relative flex flex-wrap items-center gap-1.5">
        {fund.tradingCode && <span className="chip chip-code">{fund.tradingCode}</span>}
        <FundTypeChip type={fund.fundType} />
        <span className="chip chip-soft">{fund.category}</span>
      </div>

      <h3 id={`fund-${fund.id}-name`} className="relative mt-3 text-[1.2rem] leading-snug">
        <Link to={`/funds/${fund.id}`} className="decoration-note/40 underline-offset-4 hover:underline">
          {fund.name}
        </Link>
      </h3>
      <p className="relative mt-1 text-sm text-muted">Managed by {fund.amcName}</p>

      <div className="relative mt-auto grid grid-cols-[1fr_auto] items-end gap-3 pt-5">
        <div>
          <div className="text-xs text-muted">NAV, market price</div>
          <div className="num font-display text-[2rem] leading-none tracking-tight text-ink">
            <span className="mr-1 align-top text-base font-sans text-muted">Tk</span>
            {formatNav(fund.latestNav) ?? '–'}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-muted">1 year</div>
          {fund.return1YPct !== null ? (
            <ReturnValue value={fund.return1YPct} />
          ) : (
            <span className="block max-w-[6.5rem] text-xs leading-snug text-muted" title="The sources publish less than a year of NAVs for this fund.">
              Under a year of data
            </span>
          )}
        </div>
      </div>

      <div className="relative mt-3">
        {isLoading ? (
          <SkeletonBlock className="h-11 w-full" />
        ) : (
          <Sparkline points={points} label={`${points.length} published NAVs for ${fund.name}`} />
        )}
      </div>

      <div className="relative mt-3 min-h-5">
        {source ? <SourceLine>{source}</SourceLine> : fund.latestNavDate && <SourceLine>{formatDate(fund.latestNavDate)}</SourceLine>}
      </div>

      <div className="relative mt-4 flex items-center gap-2 border-t border-line pt-4">
        <Link to={`/funds/${fund.id}`} className="btn btn-brass btn-sm">
          View fund
        </Link>
        <CompareButton fund={fund} />
        <WatchButton fund={fund} className="ml-auto" />
      </div>
    </motion.article>
  );
}

export function FundCards({ funds }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {funds.map((f, i) => (
        <FundCard key={f.id} fund={f} index={i} />
      ))}
    </div>
  );
}

export function FundTable({ funds }) {
  return (
    <div className="cert overflow-x-auto">
      <table className="w-full min-w-[56rem] text-sm">
        <caption className="sr-only">Funds matching the current search and filters</caption>
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th scope="col" className="px-4 py-3 font-semibold">Fund</th>
            <th scope="col" className="px-3 py-3 font-semibold">Type</th>
            <th scope="col" className="px-3 py-3 text-right font-semibold">
              <GlossaryTerm text={GLOSSARY.navMarket}>NAV (Tk)</GlossaryTerm>
            </th>
            <th scope="col" className="px-3 py-3 font-semibold">NAV date</th>
            <th scope="col" className="px-3 py-3 text-right font-semibold">
              <GlossaryTerm text={GLOSSARY.return1Y}>1 year</GlossaryTerm>
            </th>
            <th scope="col" className="px-3 py-3 text-right font-semibold">
              <GlossaryTerm text={GLOSSARY.aum}>Net assets</GlossaryTerm>
            </th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {funds.map((f, i) => (
            <motion.tr
              key={f.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: Math.min(i, 10) * 0.03 }}
              className="border-b border-line/70 transition-colors last:border-0 hover:bg-paper-2/60"
            >
              <th scope="row" className="px-4 py-3 text-left font-normal">
                <Link to={`/funds/${f.id}`} className="font-semibold text-ink hover:text-note hover:underline">
                  {f.name}
                </Link>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                  {f.tradingCode && <span className="chip chip-code">{f.tradingCode}</span>}
                  {f.amcName}
                </div>
              </th>
              <td className="px-3 py-3 whitespace-nowrap">{f.fundType === 'OPEN_END' ? 'Open-end' : 'Closed-end'}</td>
              <td className="num px-3 py-3 text-right font-semibold whitespace-nowrap">{formatNav(f.latestNav) ?? '–'}</td>
              <td className="px-3 py-3 whitespace-nowrap text-muted">{formatDate(f.latestNavDate)}</td>
              <td className="px-3 py-3 text-right whitespace-nowrap">
                <ReturnValue value={f.return1YPct} reason="INSUFFICIENT_HISTORY" />
              </td>
              <td className="px-3 py-3 text-right whitespace-nowrap">
                <MetricValue value={f.aumBdt} format={formatCrore} reason="NOT_DISCLOSED" />
              </td>
              <td className="px-4 py-3 text-right">
                <CompareButton fund={f} />
              </td>
            </motion.tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, totalPages, onPage }) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-3">
      <button type="button" className="btn btn-line btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </button>
      <span className="num text-sm text-muted">
        Page {page} of {totalPages}
      </span>
      <button type="button" className="btn btn-line btn-sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        Next
      </button>
    </nav>
  );
}

export function ResultsSkeleton() {
  return (
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="cert space-y-3 p-5">
          <SkeletonBlock className="h-5 w-32" />
          <SkeletonBlock className="h-6 w-4/5" />
          <SkeletonBlock className="h-10 w-1/2" />
          <SkeletonBlock className="h-11 w-full" />
        </div>
      ))}
    </div>
  );
}
