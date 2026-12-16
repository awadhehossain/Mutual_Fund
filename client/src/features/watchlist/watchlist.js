import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiDelete, apiGet, apiPut } from '../../lib/apiClient';
import { useAuth } from '../auth/AuthContext';

export const getWatchlist = (opts) => apiGet('/watchlist', undefined, opts).then((r) => r.data);

/** The signed-in investor's watchlist (empty for everyone else). */
export function useWatchlist() {
  const { isSignedIn, hasRole } = useAuth();
  return useQuery({
    queryKey: ['watchlist'],
    queryFn: ({ signal }) => getWatchlist({ signal }),
    enabled: isSignedIn && hasRole('INVESTOR'),
    staleTime: 30_000,
  });
}

/** Add or remove a fund, updating the star at once and undoing it if the request fails. */
export function useToggleWatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ fund, watching }) => (watching ? apiDelete(`/watchlist/${fund.id}`) : apiPut(`/watchlist/${fund.id}`, {})),
    onMutate: async ({ fund, watching }) => {
      await qc.cancelQueries({ queryKey: ['watchlist'] });
      const previous = qc.getQueryData(['watchlist']);
      qc.setQueryData(['watchlist'], (list = []) => (watching ? list.filter((f) => f.id !== fund.id) : [{ ...fund, addedAt: new Date().toISOString() }, ...list]));
      return { previous };
    },
    onError: (_err, _vars, ctx) => qc.setQueryData(['watchlist'], ctx?.previous),
    onSettled: () => qc.invalidateQueries({ queryKey: ['watchlist'] }),
  });
}
