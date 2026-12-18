import { Link, useParams } from 'react-router';
import { formatDate, formatNav, toNumber } from '../../../lib/format';
import { DISCLAIMER, GLOSSARY } from '../../../lib/strings';
import { ErrorState, GlossaryTerm, ReturnValue, SkeletonBlock } from '../components/Bits';
import { CompareButton } from '../components/CompareControls';
import { AboutFund, DividendHistory, DocumentsList, KeyFacts, PerformanceTable, TransparencySection } from '../components/FundDetailSections';
import WatchButton from '../../watchlist/WatchButton';
import { InvestButton } from '../../portfolio/components/RequestDialogs';
import { askUrl } from '../../assistant/assistantApi';
import { Rosette, WaveBand } from '../../../components/Guilloche';
import { PageShell } from '../../../components/Motion';
import NavChart from '../components/NavChart';
import { useDividends, useDocuments, useFund, usePerformance } from '../hooks/useFundsQueries';

/** The fund's header, set like a unit certificate on a dark note. */
function Certificate({ fund }) {
  const market = toNumber(fund.latestNav);
  const cost = toNumber(fund.latestNavAtCost);
  const gapToCost = market !== null && cost ? ((market / cost - 1) * 100).toFixed(1) : null;
  return (
    <header className="cert-deep overflow-hidden">
      <WaveBand className="block h-3 w-full opacity-80" />
      <Rosette size={420} tone="deep" spin className="pointer-events-none absolute -right-28 -top-24 opacity-35" />
      <div className="relative grid gap-8 p-6 sm:p-9 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {fund.tradingCode && <span className="chip bg-brass text-ink">{fund.tradingCode}</span>}
            <span className="chip bg-white/10 text-mint">{fund.fundType === 'OPEN_END' ? 'Open-end' : 'Closed-end, listed on DSE'}</span>
            <span className="chip bg-white/10 text-mint">{fund.category}</span>
            {fund.status && fund.status !== 'PUBLISHED' && <span className="chip bg-[#fff3d6] text-brass-ink">{fund.status === 'DRAFT' ? 'Draft: only you and administrators see this' : 'Archived'}</span>}
            {fund.dataProvenance === 'SAMPLE' && <span className="chip bg-[#fff3d6] text-brass-ink">Sample data</span>}
          </div>
          <h1 className="mt-4 text-3xl text-[#f3ead0] sm:text-[2.6rem]">{fund.name}</h1>
          <p className="mt-2 text-mint">
            Managed by{' '}
            <Link to={`/amcs/${encodeURIComponent(fund.amcName)}`} className="text-brass-2 underline decoration-brass-2/40 underline-offset-4 hover:decoration-brass-2">
              {fund.amcName}
            </Link>
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {fund.latestNav && <InvestButton fund={fund} />}
            <WatchButton fund={fund} tone="deep" className="min-h-11 px-4" />
            <CompareButton fund={fund} size="md" className="border-brass-2 text-brass-2 [background-image:linear-gradient(var(--color-brass),var(--color-brass))] hover:text-ink aria-pressed:text-ink" />
            {fund.status === 'PUBLISHED' && (
              <Link to={askUrl({ type: 'FUND', id: fund.id })} className="btn btn-ghost min-h-11">
                Ask about this fund
              </Link>
            )}
          </div>
        </div>

        <dl className="grid content-start gap-5 rounded-xl border border-brass-2/30 bg-deep-2/70 p-5">
          <div>
            <dt className="text-sm text-mint">
              <GlossaryTerm text={GLOSSARY.navMarket}>NAV per unit, market price</GlossaryTerm>
            </dt>
            <dd className="num mt-1 font-display text-5xl leading-none text-[#f3ead0]">
              <span className="mr-1.5 align-top font-sans text-lg text-mint">Tk</span>
              {formatNav(fund.latestNav) ?? '–'}
            </dd>
            <dd className="mt-2 text-xs text-mint">{fund.latestNavSource || formatDate(fund.latestNavDate)}</dd>
          </div>
          <div className="grid grid-cols-2 gap-4 border-t border-white/10 pt-4">
            <div>
              <dt className="text-xs text-mint">
                <GlossaryTerm text={GLOSSARY.navCost}>NAV at cost</GlossaryTerm>
              </dt>
              <dd className="num mt-0.5 text-lg font-semibold text-[#f3ead0]">{cost ? `Tk ${formatNav(cost)}` : '–'}</dd>
              {gapToCost !== null && <dd className="num text-xs text-mint">market is {gapToCost}% vs cost</dd>}
            </div>
            <div>
              <dt className="text-xs text-mint">Since previous NAV</dt>
              <dd className="mt-0.5 text-lg [&_.text-gain]:text-[#7fe0a5] [&_.text-loss]:text-[#ff9b8f]">
                <ReturnValue value={fund.navChange?.changePct} reason="INSUFFICIENT_HISTORY" />
              </dd>
              {fund.navChange?.previousNavDate && (
                <dd className="num text-xs text-mint">
                  Tk {formatNav(fund.navChange.previousNav)} on {formatDate(fund.navChange.previousNavDate)}
                </dd>
              )}
            </div>
          </div>
        </dl>
      </div>
      <WaveBand className="block h-3 w-full opacity-80" />
    </header>
  );
}

export default function FundDetailPage() {
  const { id } = useParams();
  const fundId = Number(id);
  const fundQuery = useFund(fundId);
  const perfQuery = usePerformance(fundId);
  const docsQuery = useDocuments(fundId);
  const dividendsQuery = useDividends(fundId);

  if (fundQuery.isLoading) {
    return (
      <PageShell className="wrap pb-24 pt-8">
        <div className="space-y-4" aria-busy="true" aria-label="Loading fund">
          <SkeletonBlock className="h-4 w-40" />
          <SkeletonBlock className="h-72 w-full" />
          <SkeletonBlock className="h-80 w-full" />
        </div>
      </PageShell>
    );
  }

  if (fundQuery.isError) {
    const notFound = fundQuery.error?.status === 404 || fundQuery.error?.status === 400;
    return (
      <PageShell className="wrap max-w-xl pb-24 pt-12">
        {notFound ? (
          <div className="cert p-8">
            <h1 className="text-3xl">This fund isn&rsquo;t listed</h1>
            <p className="mt-2 text-muted">The link may be wrong, or the fund was removed.</p>
            <Link to="/funds" className="btn btn-brass mt-6">
              Browse all funds
            </Link>
          </div>
        ) : (
          <ErrorState error={fundQuery.error} onRetry={() => fundQuery.refetch()} title="This fund could not be loaded" />
        )}
      </PageShell>
    );
  }

  const fund = fundQuery.data;
  return (
    <PageShell className="wrap pb-28 pt-6 sm:pt-8">
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-sm">
        <Link to="/funds" className="link">
          Mutual funds
        </Link>
        <span aria-hidden="true" className="text-muted">
          /
        </span>
        <span className="truncate text-muted" aria-current="page">
          {fund.tradingCode || fund.name}
        </span>
      </nav>

      <Certificate fund={fund} />

      <div className="mt-8 space-y-8">
        <NavChart fundId={fundId} />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[3fr_2fr]">
          <PerformanceTable query={perfQuery} />
          <KeyFacts fund={fund} />
        </div>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[3fr_2fr]">
          <DividendHistory query={dividendsQuery} />
          <TransparencySection t={fund.transparency} />
        </div>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[3fr_2fr]">
          <AboutFund fund={fund} />
          <DocumentsList fundId={fundId} query={docsQuery} />
        </div>
      </div>

      <p className="mt-10 text-xs text-muted">
        {DISCLAIMER}{' '}
        <Link to={`/complaints?category=FUND_DATA&about=${encodeURIComponent(`/funds/${fund.id}`)}`} className="underline">
          Report a problem with this fund&rsquo;s information
        </Link>
      </p>
    </PageShell>
  );
}
