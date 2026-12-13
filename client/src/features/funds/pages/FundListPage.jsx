import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { FUND_TYPE_LABEL, RISK_LABEL } from '../../../lib/format';
import { DISCLAIMER } from '../../../lib/strings';
import FilterPanel from '../components/FilterPanel';
import { FundCards, FundTable, Pagination, ResultsSkeleton } from '../components/FundResults';
import { ErrorState } from '../components/Bits';
import { Rosette } from '../../../components/Guilloche';
import { EASE, PageShell, Segmented } from '../../../components/Motion';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { SORT_OPTIONS, countActiveFilters, toApiParams, useFundSearchParams } from '../hooks/useFundSearchParams';
import { useFundFilters, useFunds } from '../hooks/useFundsQueries';

const PAGE_SIZE = 12;

function SearchBox({ value, onSearch }) {
  const [text, setText] = useState(value);
  const debounced = useDebouncedValue(text, 300);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (debounced.trim() !== value) onSearch(debounced.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  const typing = text.trim() !== value;
  return (
    <div className="relative">
      <label htmlFor="fund-search" className="sr-only">
        Search funds by name, trading code or asset manager
      </label>
      <svg aria-hidden="true" viewBox="0 0 20 20" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted">
        <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M13 13l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <input
        id="fund-search"
        type="search"
        maxLength={100}
        className="field h-13 rounded-xl pl-12 pr-12 text-base"
        placeholder="Search by name, trading code (e.g. GRAMEENS2) or asset manager"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <AnimatePresence>
        {typing && (
          <motion.span
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            aria-hidden="true"
            className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-note/25 border-t-note"
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function ActiveChips({ state, update }) {
  const chips = [];
  if (state.search) chips.push({ key: 'search', label: `“${state.search}”`, clear: { search: '' } });
  state.category.forEach((c) => chips.push({ key: `c-${c}`, label: c, clear: { category: state.category.filter((x) => x !== c) } }));
  state.amc.forEach((a) => chips.push({ key: `a-${a}`, label: a, clear: { amc: state.amc.filter((x) => x !== a) } }));
  if (state.riskLevel) chips.push({ key: 'risk', label: `${RISK_LABEL[state.riskLevel] || state.riskLevel} risk`, clear: { riskLevel: '' } });
  if (state.fundType) chips.push({ key: 'type', label: FUND_TYPE_LABEL[state.fundType] || state.fundType, clear: { fundType: '' } });
  if (state.minReturn1Y) chips.push({ key: 'min', label: `1-year change from ${state.minReturn1Y}%`, clear: { minReturn1Y: '' } });
  if (state.maxReturn1Y) chips.push({ key: 'max', label: `1-year change up to ${state.maxReturn1Y}%`, clear: { maxReturn1Y: '' } });
  if (state.maxExpenseRatio) chips.push({ key: 'exp', label: `Expense ratio at most ${state.maxExpenseRatio}%`, clear: { maxExpenseRatio: '' } });
  if (!chips.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Active filters">
      <AnimatePresence initial={false}>
        {chips.map((c) => (
          <motion.li
            key={c.key}
            layout
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.15 } }}
            transition={{ duration: 0.22, ease: EASE }}
          >
            <button
              type="button"
              onClick={() => update(c.clear)}
              className="group inline-flex items-center gap-1.5 rounded-lg border border-note/30 bg-mint/60 px-3 py-1 text-sm text-ink transition hover:border-note"
              aria-label={`Remove filter: ${c.label}`}
            >
              {c.label}
              <span aria-hidden="true" className="text-muted transition group-hover:rotate-90 group-hover:text-ink">
                ×
              </span>
            </button>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

export default function FundListPage() {
  const { state, update, clearFilters } = useFundSearchParams();
  const view = state.view === 'table' ? 'table' : 'cards';
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setDrawerOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const apiParams = useMemo(() => toApiParams(state, PAGE_SIZE), [state]);
  const fundsQuery = useFunds(apiParams);
  const filtersQuery = useFundFilters();
  const activeCount = countActiveFilters(state);

  const funds = fundsQuery.data?.data ?? [];
  const meta = fundsQuery.data?.meta;
  const sortValue = `${state.sort}:${state.order}`;
  const refreshing = fundsQuery.isFetching && Boolean(meta);

  const panelProps = {
    options: filtersQuery.data,
    isLoading: filtersQuery.isLoading,
    state,
    onChange: update,
    onClear: clearFilters,
    activeCount,
  };

  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-10">
      <header className="relative mb-8 grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
        <div className="max-w-2xl">
          <h1 className="text-4xl sm:text-5xl">Mutual funds</h1>
          <p className="mt-3 text-lg text-ink/80">
            Closed-end funds listed on the Dhaka Stock Exchange and open-end funds from their asset managers. Each NAV shows the date and the
            document it was published in.
          </p>
        </div>
        <Rosette size={120} className="hidden opacity-70 lg:block" />
        <div className="lg:col-span-2">
          <SearchBox value={state.search} onSearch={(search) => update({ search }, { replace: true })} />
        </div>
      </header>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[16.5rem_1fr]">
        <aside className="hidden lg:block" aria-label="Filters">
          <div className="cert sticky top-24 p-5">
            <FilterPanel {...panelProps} />
          </div>
        </aside>

        <section aria-labelledby="results-heading" aria-busy={fundsQuery.isFetching}>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h2 id="results-heading" className="mr-auto text-xl" aria-live="polite">
              {meta ? (
                <>
                  <span className="num">{meta.total}</span> {meta.total === 1 ? 'fund' : 'funds'}
                </>
              ) : (
                'Loading funds'
              )}
            </h2>
            <button type="button" className="btn btn-line btn-sm lg:hidden" onClick={() => setDrawerOpen(true)}>
              Filters{activeCount ? ` (${activeCount})` : ''}
            </button>
            <label className="flex items-center gap-2 text-sm text-muted">
              <span>Sort</span>
              <select
                className="field h-10 min-h-0 w-auto py-1.5 pr-8 text-sm"
                value={SORT_OPTIONS.some((o) => o.value === sortValue) ? sortValue : 'name:asc'}
                onChange={(e) => {
                  const [sort, order] = e.target.value.split(':');
                  update({ sort, order });
                }}
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <LayoutGroup id="view-toggle">
              <Segmented
                ariaLabel="Show results as"
                layoutId="view-pill"
                value={view}
                onChange={(v) => update({ view: v === 'cards' ? '' : v, page: state.page })}
                options={[
                  { value: 'cards', label: 'Cards' },
                  { value: 'table', label: 'Table' },
                ]}
              />
            </LayoutGroup>
          </div>

          <div className="mb-4">
            <ActiveChips state={state} update={update} />
          </div>

          <motion.div animate={{ opacity: refreshing ? 0.55 : 1 }} transition={{ duration: 0.2 }}>
            {fundsQuery.isLoading ? (
              <ResultsSkeleton />
            ) : fundsQuery.isError ? (
              <ErrorState error={fundsQuery.error} onRetry={() => fundsQuery.refetch()} title="Funds could not be loaded" />
            ) : funds.length === 0 ? (
              <div className="cert flex flex-col items-start gap-3 p-8">
                <h3 className="text-xl">No funds match</h3>
                <p className="text-muted">Try a shorter search, or clear the filters.</p>
                <button type="button" className="btn btn-line btn-sm" onClick={clearFilters}>
                  Clear search and filters
                </button>
              </div>
            ) : view === 'table' ? (
              <FundTable funds={funds} />
            ) : (
              <FundCards funds={funds} />
            )}
          </motion.div>

          {meta && <Pagination page={meta.page} totalPages={meta.totalPages} onPage={(page) => update({ page })} />}
          <p className="mt-10 text-xs text-muted">{DISCLAIMER}</p>
        </section>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {drawerOpen && (
              <div className="fixed inset-0 z-50 lg:hidden">
                <motion.button
                  type="button"
                  aria-label="Close filters"
                  className="absolute inset-0 bg-deep/50"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setDrawerOpen(false)}
                />
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Filters"
                  className="absolute inset-y-0 left-0 w-[min(22rem,90vw)] overflow-y-auto bg-paper p-5 shadow-2xl"
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%' }}
                  transition={{ duration: 0.35, ease: EASE }}
                >
                  <FilterPanel {...panelProps} />
                  <button type="button" className="btn btn-brass mt-6 w-full" onClick={() => setDrawerOpen(false)}>
                    Show {meta ? meta.total : ''} funds
                  </button>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </PageShell>
  );
}
