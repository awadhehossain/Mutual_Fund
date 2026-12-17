import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { PageShell, Segmented } from '../../../components/Motion';
import { Rosette } from '../../../components/Guilloche';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import { useDebouncedValue } from '../../funds/hooks/useDebouncedValue';
import { useAuth } from '../../auth/AuthContext';
import { CATEGORY_OPTIONS, CampaignCard, SimulationNote } from '../components/CampaignBits';
import * as api from '../campaignApi';

const TABS = [
  { value: 'OPEN', label: 'Open now' },
  { value: 'APPROVED', label: 'Opening soon' },
  { value: 'FUNDED', label: 'Funded' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'UNSUCCESSFUL', label: 'Did not reach target' },
];
const SORTS = [
  ['closing', 'Closing soonest'],
  ['newest', 'Newest'],
  ['progress', 'Closest to target'],
];
const EMPTY = {
  OPEN: 'No campaign is open right now.',
  APPROVED: 'No approved campaign is waiting to open.',
  FUNDED: 'No campaign has reached its target yet.',
  COMPLETED: 'No campaign has been completed yet.',
  UNSUCCESSFUL: 'No campaign has closed below its target.',
};

export default function CampaignListPage() {
  const { hasRole } = useAuth();
  const [params, setParams] = useSearchParams();
  const status = TABS.some((t) => t.value === params.get('status')) ? params.get('status') : 'OPEN';
  const category = params.get('category') || '';
  const sort = params.get('sort') || 'closing';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [text, setText] = useState(params.get('q') || '');
  const search = useDebouncedValue(text.trim(), 300);

  const set = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if (search !== (params.get('q') || '')) set({ q: search });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const query = { status, category: category || undefined, sort, search: search || undefined, page, limit: 12 };
  const list = useQuery({ queryKey: ['campaigns', query], queryFn: ({ signal }) => api.listCampaigns(query, { signal }), placeholderData: keepPreviousData });

  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-10">
      <header className="relative flex flex-wrap items-end gap-6">
        <div className="mr-auto max-w-2xl">
          <h1 className="text-4xl sm:text-5xl">Crowdfunding</h1>
          <p className="mt-3 text-ink/75">
            Projects from small businesses, farms, energy and local infrastructure, each checked by a FundBridge administrator before it opens.
          </p>
          <SimulationNote className="mt-3" />
        </div>
        {hasRole('ORGANIZER') && (
          <Link to="/organizer" className="btn btn-line">
            My campaigns
          </Link>
        )}
        <Rosette size={120} preset="medallion" className="hidden opacity-60 lg:block" />
      </header>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Segmented ariaLabel="Show campaigns" layoutId="campaign-tabs" value={status} onChange={(v) => set({ status: v === 'OPEN' ? '' : v })} options={TABS} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <div>
          <label htmlFor="campaign-search" className="sr-only">
            Search campaigns by title, organizer or district
          </label>
          <input id="campaign-search" type="search" className="field" placeholder="Search by title, organizer or district" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <div>
          <label htmlFor="campaign-category" className="sr-only">
            Category
          </label>
          <select id="campaign-category" className="field" value={category} onChange={(e) => set({ category: e.target.value })}>
            <option value="">All categories</option>
            {CATEGORY_OPTIONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="campaign-sort" className="sr-only">
            Sort by
          </label>
          <select id="campaign-sort" className="field" value={sort} onChange={(e) => set({ sort: e.target.value === 'closing' ? '' : e.target.value })}>
            {SORTS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-6" aria-busy={list.isFetching}>
        {list.isError ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} title="Campaigns could not be loaded" />
        ) : list.isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <SkeletonBlock key={i} className="h-64" />
            ))}
          </div>
        ) : list.data.data.length === 0 ? (
          <div className="cert flex flex-col items-center p-10 text-center">
            <Rosette size={80} />
            <p className="mt-4 font-display text-2xl">{search || category ? 'No campaign matches' : EMPTY[status]}</p>
            {(search || category) && (
              <button
                type="button"
                className="btn btn-line btn-sm mt-5"
                onClick={() => {
                  setText('');
                  set({ q: '', category: '' });
                }}
              >
                Clear search and category
              </button>
            )}
          </div>
        ) : (
          <>
            <p className="num mb-3 text-sm text-muted" aria-live="polite">
              {list.data.meta.total} campaign{list.data.meta.total === 1 ? '' : 's'}
            </p>
            <div className={`grid gap-5 sm:grid-cols-2 lg:grid-cols-3 transition-opacity ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
              {list.data.data.map((c) => (
                <CampaignCard key={c.id} c={c} />
              ))}
            </div>
            {list.data.meta.totalPages > 1 && (
              <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-3">
                <button type="button" className="btn btn-line btn-sm" disabled={page <= 1} onClick={() => set({ page: String(page - 1) })}>
                  Previous
                </button>
                <span className="num text-sm text-muted">
                  Page {page} of {list.data.meta.totalPages}
                </span>
                <button type="button" className="btn btn-line btn-sm" disabled={page >= list.data.meta.totalPages} onClick={() => set({ page: String(page + 1) })}>
                  Next
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </PageShell>
  );
}
