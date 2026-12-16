import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Rosette } from '../../../components/Guilloche';
import { formatCrore, formatDate } from '../../../lib/format';
import { DISCLAIMER } from '../../../lib/strings';
import { ErrorState, SkeletonBlock } from '../components/Bits';
import { FundCards } from '../components/FundResults';
import { getAmc, getAmcs } from '../api/fundsApi';

/** Figures built only from the published funds' own data. */
function AmcFacts({ amc }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[
        ['Funds on FundBridge', amc.fundCount],
        ['Listed on DSE', amc.closedEndCount],
        ['Open-end', amc.openEndCount],
        [
          'Net assets',
          amc.totalNetAssetsBdt ? formatCrore(amc.totalNetAssetsBdt) : 'Not available',
          amc.fundsWithNetAssets < amc.fundCount ? `${amc.fundsWithNetAssets} of ${amc.fundCount} funds disclose it` : null,
        ],
      ].map(([label, value, note]) => (
        <div key={label} className="rounded-lg bg-paper-2/70 p-3">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="num mt-1 font-display text-2xl">{value}</dd>
          {note && <dd className="text-xs text-muted">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function AmcListPage() {
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['amcs'], queryFn: ({ signal }) => getAmcs({ signal }).then((r) => r.data) });
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <h1 className="text-4xl sm:text-5xl">Asset managers</h1>
      <p className="mt-3 max-w-2xl text-ink/75">
        The companies that run the funds on FundBridge. Figures add up the funds&rsquo; own published data; they are not company accounts.
      </p>
      <div className="mt-8 grid gap-5 md:grid-cols-2">
        {isLoading
          ? Array.from({ length: 4 }, (_, i) => <SkeletonBlock key={i} className="h-48" />)
          : isError
            ? <ErrorState error={error} onRetry={() => refetch()} title="Asset managers could not be loaded" />
            : data.map((a) => (
                <article key={a.name} className="cert group relative overflow-hidden p-6">
                  <Rosette size={140} preset="small" className="pointer-events-none absolute -right-12 -top-12 opacity-25 transition-transform duration-700 group-hover:rotate-45" />
                  <h2 className="relative text-2xl">
                    <Link to={`/amcs/${encodeURIComponent(a.name)}`} className="hover:underline">
                      {a.name}
                    </Link>
                  </h2>
                  <p className="relative mt-1 text-sm text-muted">{a.fullName || 'Full name not given in the sources'}</p>
                  <p className="relative mt-4 text-sm text-ink/80">
                    {a.fundCount} {a.fundCount === 1 ? 'fund' : 'funds'}: {a.categories.join(', ')}. Latest NAV {formatDate(a.latestNavDate)}.
                  </p>
                  <Link to={`/amcs/${encodeURIComponent(a.name)}`} className="btn btn-line btn-sm relative mt-5">
                    See their funds
                  </Link>
                </article>
              ))}
      </div>
    </PageShell>
  );
}

export function AmcPage() {
  const { name } = useParams();
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['amc', name], queryFn: ({ signal }) => getAmc(name, { signal }).then((r) => r.data) });
  return (
    <PageShell className="wrap pb-28 pt-6 sm:pt-8">
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-sm">
        <Link to="/amcs" className="link">
          Asset managers
        </Link>
        <span aria-hidden="true" className="text-muted">/</span>
        <span className="text-muted" aria-current="page">{name}</span>
      </nav>
      {isLoading ? (
        <SkeletonBlock className="h-64" />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => refetch()} title={error.status === 404 ? 'No published funds for this asset manager' : 'This page could not be loaded'} />
      ) : (
        <>
          <header className="mb-8">
            <h1 className="text-4xl sm:text-5xl">{data.name}</h1>
            <p className="mt-2 text-lg text-ink/75">{data.fullName || 'Full name not given in the sources'}</p>
            {data.website && (
              <a href={data.website} target="_blank" rel="noreferrer" className="link mt-2 inline-block text-sm">
                {new URL(data.website).hostname}
              </a>
            )}
            <div className="mt-6">
              <AmcFacts amc={data} />
            </div>
            {data.sourceNote && <p className="mt-3 text-xs text-muted">{data.sourceNote}.</p>}
          </header>
          <h2 className="mb-4 text-2xl">Funds</h2>
          <FundCards funds={data.funds} />
          <p className="mt-10 text-xs text-muted">{DISCLAIMER}</p>
        </>
      )}
    </PageShell>
  );
}
