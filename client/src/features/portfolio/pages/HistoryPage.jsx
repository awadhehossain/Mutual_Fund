import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { SkeletonRows } from '../../../components/ui';
import { formatDate, formatMoney, formatNav } from '../../../lib/format';
import { ErrorState } from '../../funds/components/Bits';
import PortfolioNav from '../components/PortfolioNav';
import { SimulatedBadge } from '../components/RequestDialogs';
import * as api from '../portfolioApi';

const units = (u) => Number(u).toLocaleString('en-US', { minimumFractionDigits: 6 });

export default function HistoryPage() {
  const q = useQuery({ queryKey: ['portfolio-history'], queryFn: ({ signal }) => api.getHistory({ signal }) });
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <PortfolioNav />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-4xl sm:text-5xl">History</h1>
        <SimulatedBadge />
      </div>
      <p className="mt-3 max-w-2xl text-ink/75">
        One line for each approved request, with the NAV that was used, so every figure can be checked again. Lines are never changed or deleted.
      </p>
      <div className="mt-8">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Your history could not be loaded" />
        ) : (
          <div className="cert overflow-x-auto">
            <table className="w-full min-w-[56rem] text-sm">
              <caption className="sr-only">Approved simulated transactions</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Request date</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Fund</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Units</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">NAV used</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Amount</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Realized</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Units after</th>
                </tr>
              </thead>
              <tbody>
                {q.isLoading ? (
                  <SkeletonRows cols={7} rows={4} />
                ) : q.data.events.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-muted">
                      Nothing yet. Approved requests appear here.
                    </td>
                  </tr>
                ) : (
                  q.data.events.map((e) => (
                    <tr key={e.id} className="border-b border-line/70 last:border-0">
                      <td className="px-4 py-3">
                        {formatDate(e.effectiveDate)}
                        <span className={`block text-xs font-semibold ${e.kind === 'INVESTMENT' ? 'text-note' : 'text-brass-ink'}`}>{e.kind === 'INVESTMENT' ? 'Investment' : 'Withdrawal'}</span>
                      </td>
                      <td className="px-3 py-3">
                        <Link to={`/funds/${e.fundId}`} className="link">
                          {e.fundName}
                        </Link>
                      </td>
                      <td className="num px-3 py-3 text-right">
                        {e.kind === 'INVESTMENT' ? '+' : '−'}
                        {units(e.units)}
                      </td>
                      <td className="num px-3 py-3 text-right">
                        Tk {formatNav(e.navValue, 4)}
                        <span className="block text-xs text-muted">{formatDate(e.navDate)}</span>
                      </td>
                      <td className="num px-3 py-3 text-right">{formatMoney(e.amountBdt)}</td>
                      <td className="num px-3 py-3 text-right">{e.realizedGainBdt === null ? '–' : formatMoney(e.realizedGainBdt)}</td>
                      <td className="num px-4 py-3 text-right">{units(e.unitsAfter)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageShell>
  );
}
