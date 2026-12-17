import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Rosette } from '../../../components/Guilloche';
import { SkeletonRows, StatusBadge, formatDateTime } from '../../../components/ui';
import { ErrorState } from '../../funds/components/Bits';
import { ProgressStrip, SimulationNote, tk } from '../components/CampaignBits';
import * as api from '../campaignApi';

export default function MyContributionsPage() {
  const q = useQuery({ queryKey: ['my-contributions'], queryFn: ({ signal }) => api.myContributions({ signal }) });
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <h1 className="text-4xl sm:text-5xl">Your contributions</h1>
      <SimulationNote className="mt-3 max-w-2xl" />
      {q.data && q.data.items.length > 0 && (
        <dl className="mt-6 flex flex-wrap gap-8">
          <div>
            <dt className="text-sm text-muted">Recorded in total</dt>
            <dd className="num font-display text-4xl">{tk(q.data.totalBdt)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">Campaigns</dt>
            <dd className="num font-display text-4xl">{q.data.campaigns}</dd>
          </div>
        </dl>
      )}
      <div className="mt-8">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Your contributions could not be loaded" />
        ) : q.data && q.data.items.length === 0 ? (
          <div className="cert flex flex-col items-center p-10 text-center">
            <Rosette size={80} />
            <p className="mt-4 font-display text-2xl">No contributions yet</p>
            <Link to="/campaigns" className="btn btn-brass mt-6">
              Browse open campaigns
            </Link>
          </div>
        ) : (
          <div className="cert overflow-x-auto">
            <table className="w-full min-w-[44rem] text-sm">
              <caption className="sr-only">Your simulated contributions</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Campaign</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Amount</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Recorded</th>
                  <th scope="col" className="w-48 px-3 py-3 font-semibold">Campaign progress</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {q.isLoading ? (
                  <SkeletonRows cols={5} rows={4} />
                ) : (
                  q.data.items.map((x) => (
                    <tr key={x.id} className="border-b border-line/70 last:border-0">
                      <td className="px-4 py-3">
                        <Link to={`/campaigns/${x.campaignId}`} className="link font-semibold">
                          {x.campaignTitle}
                        </Link>
                      </td>
                      <td className="num px-3 py-3 text-right font-semibold">{tk(x.amountBdt)}</td>
                      <td className="px-3 py-3 text-muted">{formatDateTime(x.createdAt)}</td>
                      <td className="px-3 py-3">
                        <ProgressStrip pct={x.progressPct} label={`${x.progressPct}% of the target`} />
                        <span className="num text-xs text-muted">{x.progressPct}%</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="flex flex-wrap gap-1">
                          <StatusBadge status={x.campaignStatus} />
                          {x.status === 'REVERSED' && <StatusBadge status="REVERSED" />}
                        </span>
                      </td>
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
