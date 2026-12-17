import { Link } from 'react-router';
import { PageShell } from '../../components/Motion';
import { Rosette } from '../../components/Guilloche';
import { ErrorState } from '../funds/components/Bits';
import { FundCards, ResultsSkeleton } from '../funds/components/FundResults';
import { useWatchlist } from './watchlist';

export default function WatchlistPage() {
  const { data, isLoading, isError, error, refetch } = useWatchlist();
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <h1 className="text-4xl sm:text-5xl">Your watchlist</h1>
      <p className="mt-3 max-w-2xl text-ink/75">Funds you follow, with their latest published NAV. Only you can see this list.</p>
      <div className="mt-8">
        {isLoading ? (
          <ResultsSkeleton />
        ) : isError ? (
          <ErrorState error={error} onRetry={() => refetch()} title="Your watchlist could not be loaded" />
        ) : data.length === 0 ? (
          <div className="cert flex flex-col items-center p-10 text-center">
            <Rosette size={90} />
            <p className="mt-4 font-display text-2xl">Nothing on your watchlist yet</p>
            <p className="mt-1 text-sm text-muted">Press &ldquo;Watch&rdquo; on any fund to follow it here.</p>
            <Link to="/funds" className="btn btn-brass mt-6">
              Browse funds
            </Link>
          </div>
        ) : (
          <FundCards funds={data} />
        )}
      </div>
    </PageShell>
  );
}
