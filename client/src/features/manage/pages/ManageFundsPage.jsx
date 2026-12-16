import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { PageShell, Segmented } from '../../../components/Motion';
import { SkeletonRows, StatusBadge, formatDateTime } from '../../../components/ui';
import { formatDate, formatNav } from '../../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { ErrorState } from '../../funds/components/Bits';
import * as api from '../manageApi';

/** The "review" state shown next to a draft fund. */
export function reviewState(f) {
  if (f.status !== 'DRAFT') return null;
  if (f.reviewRequestedAt) return 'IN_REVIEW';
  if (f.reviewNote) return 'RETURNED';
  return null;
}

export default function ManageFundsPage() {
  const { user, hasRole } = useAuth();
  const admin = hasRole('ADMIN');
  const [status, setStatus] = useState('');
  const funds = useQuery({ queryKey: ['manage-funds', status], queryFn: ({ signal }) => api.listManageFunds({ status }, { signal }) });

  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <div className="flex flex-wrap items-end gap-4">
        <div className="mr-auto">
          <h1 className="text-4xl sm:text-5xl">Manage funds</h1>
          <p className="mt-3 max-w-2xl text-ink/75">
            {admin ? 'Every fund on FundBridge.' : `Funds of ${user.amcName}.`} New funds start as drafts. NAVs from fund managers are published
            after an administrator approves them.
          </p>
        </div>
        <Link to="/manage/funds/new" className="btn btn-brass">
          New fund
        </Link>
      </div>

      <div className="mt-8">
        <Segmented
          ariaLabel="Show funds with status"
          layoutId="manage-status"
          value={status}
          onChange={setStatus}
          options={[
            { value: '', label: 'All' },
            { value: 'DRAFT', label: 'Drafts' },
            { value: 'PUBLISHED', label: 'Published' },
            { value: 'ARCHIVED', label: 'Archived' },
          ]}
        />
      </div>

      <div className="mt-5">
        {funds.isError ? (
          <ErrorState error={funds.error} onRetry={() => funds.refetch()} title="Your funds could not be loaded" />
        ) : (
          <div className="cert overflow-x-auto">
            <table className="w-full min-w-[50rem] text-sm">
              <caption className="sr-only">Funds you can manage</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Fund</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Latest NAV</th>
                  <th scope="col" className="px-3 py-3 font-semibold">NAVs waiting</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {funds.isLoading ? (
                  <SkeletonRows cols={5} />
                ) : funds.data.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted">
                      No funds here yet. Press &ldquo;New fund&rdquo; to add one.
                    </td>
                  </tr>
                ) : (
                  funds.data.map((f, i) => (
                    <motion.tr key={f.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 12) * 0.02 }} className="border-b border-line/70 last:border-0">
                      <th scope="row" className="px-4 py-3 text-left font-normal">
                        <Link to={`/manage/funds/${f.id}`} className="font-semibold hover:text-note hover:underline">
                          {f.name}
                        </Link>
                        <span className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                          {f.tradingCode && <span className="chip chip-code">{f.tradingCode}</span>}
                          {f.amcName}
                          {f.dataProvenance === 'SAMPLE' && <span className="chip chip-open">Sample data</span>}
                        </span>
                      </th>
                      <td className="px-3 py-3">
                        <span className="flex flex-wrap gap-1">
                          <StatusBadge status={f.status} />
                          {reviewState(f) && <StatusBadge status={reviewState(f)} />}
                        </span>
                      </td>
                      <td className="num px-3 py-3 text-right whitespace-nowrap">
                        {f.latestNav ? (
                          <>
                            Tk {formatNav(f.latestNav)}
                            <span className="block text-xs text-muted">{formatDate(f.latestNavDate)}</span>
                          </>
                        ) : (
                          <span className="text-muted">None yet</span>
                        )}
                      </td>
                      <td className="px-3 py-3">{f.pendingNavCount ? <StatusBadge status="PENDING" label={`${f.pendingNavCount} waiting`} /> : <span className="text-muted">–</span>}</td>
                      <td className="px-4 py-3 text-right">
                        <Link to={`/manage/funds/${f.id}`} className="btn btn-line btn-sm">
                          Open<span className="sr-only"> {f.name}</span>
                        </Link>
                      </td>
                    </motion.tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
        {funds.data && <p className="mt-3 text-sm text-muted">{funds.data.length} funds{funds.data[0]?.updatedAt ? `, last change ${formatDateTime(funds.data[0].updatedAt)}` : ''}</p>}
      </div>
    </PageShell>
  );
}
