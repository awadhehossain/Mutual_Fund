import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';

// Every search, filter, sort and page choice lives in the URL, so results can be shared,
// bookmarked, and survive a refresh or the browser's back button.

export const SORT_OPTIONS = [
  { value: 'name:asc', label: 'Name (A to Z)' },
  { value: 'return1Y:desc', label: '1-year return, highest first' },
  { value: 'return1Y:asc', label: '1-year return, lowest first' },
  { value: 'latestNav:desc', label: 'Latest NAV, highest first' },
  { value: 'aum:desc', label: 'Net assets, largest first' },
];

const MULTI_KEYS = ['category', 'amc'];
const SINGLE_KEYS = ['search', 'fundType', 'riskLevel', 'minReturn1Y', 'maxReturn1Y', 'maxExpenseRatio', 'sort', 'order', 'view'];
const FILTER_KEYS = ['search', 'category', 'amc', 'fundType', 'riskLevel', 'minReturn1Y', 'maxReturn1Y', 'maxExpenseRatio'];

export function parseFundSearch(searchParams) {
  const state = {};
  for (const key of MULTI_KEYS) state[key] = searchParams.getAll(key).filter(Boolean);
  for (const key of SINGLE_KEYS) state[key] = searchParams.get(key) || '';
  state.sort = state.sort || 'name';
  state.order = state.order === 'desc' ? 'desc' : 'asc';
  const page = Number(searchParams.get('page'));
  state.page = Number.isInteger(page) && page > 0 ? page : 1;
  return state;
}

/** Turns URL state into API query params (drops UI-only keys like view). */
export function toApiParams(state, limit = 12) {
  const params = {
    search: state.search || undefined,
    category: state.category.length ? state.category : undefined,
    amc: state.amc.length ? state.amc : undefined,
    fundType: state.fundType || undefined,
    riskLevel: state.riskLevel || undefined,
    minReturn1Y: state.minReturn1Y || undefined,
    maxReturn1Y: state.maxReturn1Y || undefined,
    maxExpenseRatio: state.maxExpenseRatio || undefined,
    sort: state.sort,
    order: state.order,
    page: state.page,
    limit,
  };
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined));
}

export function countActiveFilters(state) {
  return FILTER_KEYS.reduce((n, key) => {
    const v = state[key];
    if (Array.isArray(v)) return n + v.length;
    return n + (v ? 1 : 0);
  }, 0);
}

export function useFundSearchParams() {
  const [searchParams, setSearchParams] = useSearchParams();
  const state = useMemo(() => parseFundSearch(searchParams), [searchParams]);

  /**
   * Updates some keys. Any filter change goes back to page 1 unless `page` is part of the update.
   * Use { replace: true } for typing, so every keystroke doesn't add a history entry.
   */
  const update = useCallback(
    (partial, { replace = false } = {}) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(partial)) {
            next.delete(key);
            if (Array.isArray(value)) value.filter(Boolean).forEach((v) => next.append(key, v));
            else if (value !== undefined && value !== null && value !== '') next.set(key, String(value));
          }
          if (!('page' in partial)) next.delete('page');
          if (next.get('page') === '1') next.delete('page');
          return next;
        },
        { replace },
      );
    },
    [setSearchParams],
  );

  const clearFilters = useCallback(() => {
    update(Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])));
  }, [update]);

  return { state, update, clearFilters };
}
