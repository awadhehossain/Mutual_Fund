import { keepPreviousData, useQuery } from '@tanstack/react-query';
import * as api from '../api/fundsApi';

export function useFunds(params) {
  return useQuery({
    queryKey: ['funds', params],
    queryFn: ({ signal }) => api.getFunds(params, { signal }),
    placeholderData: keepPreviousData, // keeps the old page on screen while the next one loads
  });
}

export function useFundFilters() {
  return useQuery({
    queryKey: ['fund-filters'],
    queryFn: ({ signal }) => api.getFundFilters({ signal }).then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  });
}

export function useFund(id) {
  return useQuery({
    queryKey: ['fund', id],
    queryFn: ({ signal }) => api.getFund(id, { signal }).then((r) => r.data),
    enabled: Boolean(id),
  });
}

export function useNavHistory(id, range) {
  return useQuery({
    queryKey: ['fund-nav', id, range],
    queryFn: ({ signal }) => api.getNavHistory(id, range, { signal }).then((r) => r.data),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  });
}

export function usePerformance(id) {
  return useQuery({
    queryKey: ['fund-performance', id],
    queryFn: ({ signal }) => api.getPerformance(id, { signal }).then((r) => r.data),
    enabled: Boolean(id),
  });
}

export function useDocuments(id) {
  return useQuery({
    queryKey: ['fund-documents', id],
    queryFn: ({ signal }) => api.getDocuments(id, { signal }).then((r) => r.data),
    enabled: Boolean(id),
  });
}

export function useCompare(ids) {
  return useQuery({
    queryKey: ['fund-compare', ids],
    queryFn: ({ signal }) => api.compareFunds(ids, { signal }).then((r) => r.data),
    enabled: ids.length >= 2 && ids.length <= 4,
    placeholderData: keepPreviousData,
  });
}

export function useDividends(id) {
  return useQuery({
    queryKey: ['fund-dividends', id],
    queryFn: ({ signal }) => api.getDividends(id, { signal }).then((r) => r.data),
    enabled: Boolean(id),
  });
}
