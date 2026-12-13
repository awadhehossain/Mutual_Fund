import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { motion } from 'motion/react';
import { PageShell } from '../../../components/Motion';
import { ROLE_LABEL, RoleChips, SkeletonRows, StatusBadge, formatDateTime } from '../../../components/ui';
import { ErrorState } from '../../funds/components/Bits';
import { useDebouncedValue } from '../../funds/hooks/useDebouncedValue';
import * as adminApi from '../adminApi';
import UserEditor from '../components/UserEditor';
import AdminNav from '../components/AdminNav';

export default function AdminUsersPage() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page')) || 1;
  const role = params.get('role') || '';
  const status = params.get('status') || '';
  const [search, setSearch] = useState(params.get('search') || '');
  const debounced = useDebouncedValue(search.trim(), 300);
  const [editing, setEditing] = useState(null);

  const update = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if (debounced !== (params.get('search') || '')) update({ search: debounced });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const query = { search: params.get('search') || undefined, role: role || undefined, status: status || undefined, page, limit: 20 };
  const users = useQuery({ queryKey: ['admin-users', query], queryFn: ({ signal }) => adminApi.listUsers(query, { signal }), placeholderData: keepPreviousData });
  const overview = useQuery({ queryKey: ['admin-overview'], queryFn: adminApi.getOverview });
  const meta = users.data?.meta;

  return (
    <PageShell className="wrap pb-24 pt-8 sm:pt-12">
      <AdminNav />
      <h1 className="text-4xl sm:text-5xl">Users and roles</h1>
      <p className="mt-3 max-w-2xl text-ink/75">Grant roles, assign fund managers to their AMC, unlock or disable accounts. Every change goes into the audit log.</p>

      <div className="mt-8 flex flex-wrap items-end gap-3">
        <label className="flex min-w-[15rem] flex-1 flex-col">
          <span className="text-sm font-semibold">Search</span>
          <input type="search" className="field mt-1.5" placeholder="Name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label className="flex flex-col">
          <span className="text-sm font-semibold">Role</span>
          <select className="field mt-1.5 w-auto" value={role} onChange={(e) => update({ role: e.target.value })}>
            <option value="">All roles</option>
            {Object.entries(ROLE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col">
          <span className="text-sm font-semibold">Status</span>
          <select className="field mt-1.5 w-auto" value={status} onChange={(e) => update({ status: e.target.value })}>
            <option value="">Any status</option>
            <option value="ACTIVE">Active</option>
            <option value="LOCKED">Locked</option>
            <option value="DISABLED">Disabled</option>
          </select>
        </label>
      </div>

      <div className="mt-6">
        {users.isError ? (
          <ErrorState error={users.error} onRetry={() => users.refetch()} title="Users could not be loaded" />
        ) : (
          <div className="cert overflow-x-auto">
            <table className="w-full min-w-[52rem] text-sm">
              <caption className="sr-only">User accounts</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Name</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Roles</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Last sign-in</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Joined</th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className={users.isFetching ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
                {users.isLoading ? (
                  <SkeletonRows cols={6} />
                ) : users.data.data.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-muted">
                      No accounts match. Clear the search or filters.
                    </td>
                  </tr>
                ) : (
                  users.data.data.map((u, i) => (
                    <motion.tr key={u.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.02 }} className="border-b border-line/70 last:border-0">
                      <th scope="row" className="px-4 py-3 text-left font-normal">
                        <span className="block font-semibold">{u.fullName}</span>
                        <span className="block text-xs text-muted">{u.email}</span>
                      </th>
                      <td className="px-3 py-3">
                        <RoleChips roles={u.roles} />
                        {u.amcName && <span className="mt-1 block text-xs text-muted">AMC: {u.amcName}</span>}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={u.lockedUntil ? 'LOCKED' : u.status} />
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-muted">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-muted">{formatDateTime(u.createdAt).split(',')[0]}</td>
                      <td className="px-4 py-3 text-right">
                        <button type="button" className="btn btn-line btn-sm" onClick={() => setEditing(u)}>
                          Manage<span className="sr-only"> {u.fullName}</span>
                        </button>
                      </td>
                    </motion.tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
        {meta && meta.totalPages > 1 && (
          <nav aria-label="Pages" className="mt-6 flex items-center justify-center gap-3">
            <button type="button" className="btn btn-line btn-sm" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>
              Previous
            </button>
            <span className="num text-sm text-muted">
              Page {page} of {meta.totalPages}
            </span>
            <button type="button" className="btn btn-line btn-sm" disabled={page >= meta.totalPages} onClick={() => update({ page: String(page + 1) })}>
              Next
            </button>
          </nav>
        )}
        {meta && <p className="mt-3 text-sm text-muted">{meta.total} accounts</p>}
      </div>

      <UserEditor user={editing} amcNames={overview.data?.amcNames ?? []} onClose={() => setEditing(null)} />
    </PageShell>
  );
}
