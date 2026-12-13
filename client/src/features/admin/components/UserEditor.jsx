import { useEffect, useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Dialog, ROLE_LABEL, Spinner, StatusBadge, formatDateTime } from '../../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import * as adminApi from '../adminApi';

const ROLE_HELP = {
  INVESTOR: 'Browse, compare, make simulated requests, see own portfolio.',
  FUND_MANAGER: 'Edit the funds of one AMC and submit NAV data.',
  ORGANIZER: 'Create and submit crowdfunding campaigns.',
  EXPERT: 'Offer consultations to investors.',
  ADMIN: 'Manage users, review submissions, read the audit log.',
};

/** Edit one user's roles, AMC, status and lock. Every save is written to the audit log by the API. */
export default function UserEditor({ user, amcNames, onClose }) {
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const amcListId = useId();
  const [roles, setRoles] = useState([]);
  const [amcName, setAmcName] = useState('');
  const [result, setResult] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (user) {
      setRoles(user.roles);
      setAmcName(user.amcName || '');
      setResult(null);
      setFieldErrors({});
    }
  }, [user]);

  const done = (text) => (updated) => {
    qc.invalidateQueries({ queryKey: ['admin-users'] });
    qc.invalidateQueries({ queryKey: ['admin-overview'] });
    setResult({ tone: 'success', text });
    return updated;
  };
  const failed = (err) => {
    setFieldErrors(err.fieldMap ? err.fieldMap() : {});
    setResult({ tone: 'error', text: err.message });
  };

  const saveRoles = useMutation({ mutationFn: () => adminApi.setUserRoles(user.id, { roles, amcName }), onSuccess: done('Roles saved.'), onError: failed });
  const toggleStatus = useMutation({
    mutationFn: () => adminApi.setUserStatus(user.id, user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'),
    onSuccess: (u) => {
      done(u.status === 'DISABLED' ? 'Account disabled. The user was signed out everywhere.' : 'Account enabled.')(u);
      onClose(u);
    },
    onError: failed,
  });
  const unlock = useMutation({ mutationFn: () => adminApi.unlockUser(user.id), onSuccess: done('Account unlocked.'), onError: failed });

  const busy = saveRoles.isPending || toggleStatus.isPending || unlock.isPending;
  const isMe = user && me && user.id === me.id;
  const toggleRole = (role) => setRoles((r) => (r.includes(role) ? r.filter((x) => x !== role) : [...r, role]));
  const current = saveRoles.data || unlock.data || user;

  return (
    <Dialog open={Boolean(user)} onClose={() => onClose()} title={user ? user.fullName : ''} width="max-w-xl">
      {user && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <span>{user.email}</span>
            <StatusBadge status={current.lockedUntil ? 'LOCKED' : user.status} />
            {user.lastLoginAt && <span>Last sign-in {formatDateTime(user.lastLoginAt)}</span>}
          </div>
          {result && <Alert tone={result.tone}>{result.text}</Alert>}

          <fieldset>
            <legend className="font-display text-xl">Roles</legend>
            <div className="mt-3 grid gap-2">
              {Object.keys(ROLE_LABEL).map((role) => {
                const checked = roles.includes(role);
                const locked = isMe && role === 'ADMIN';
                return (
                  <label
                    key={role}
                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                      checked ? 'border-note/50 bg-mint/50' : 'border-line hover:bg-paper-2/60'
                    } ${locked ? 'cursor-not-allowed opacity-70' : ''}`}
                  >
                    <input type="checkbox" className="mt-1 h-4 w-4 accent-note" checked={checked} disabled={locked || busy} onChange={() => toggleRole(role)} />
                    <span>
                      <span className="block font-semibold">{ROLE_LABEL[role]}</span>
                      <span className="block text-sm text-muted">{locked ? 'You can’t remove your own administrator role.' : ROLE_HELP[role]}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            {fieldErrors.roles && <p className="mt-2 text-sm text-loss">{fieldErrors.roles}</p>}
          </fieldset>

          {roles.includes('FUND_MANAGER') && (
            <div>
              <label htmlFor={`${amcListId}-input`} className="text-sm font-semibold">
                AMC this fund manager works for
              </label>
              <input
                id={`${amcListId}-input`}
                list={amcListId}
                className={`field mt-1.5 ${fieldErrors.amcName ? 'border-loss' : ''}`}
                value={amcName}
                onChange={(e) => setAmcName(e.target.value)}
                placeholder="Choose or type an AMC name"
              />
              <datalist id={amcListId}>
                {amcNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
              {fieldErrors.amcName ? (
                <p className="mt-1 text-sm text-loss">{fieldErrors.amcName}</p>
              ) : (
                <p className="mt-1 text-xs text-muted">Must match the AMC name on the funds exactly; they can only edit those funds.</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2 border-t border-line pt-5">
            <button type="button" className="btn btn-brass" disabled={busy || roles.length === 0} onClick={() => saveRoles.mutate()}>
              {saveRoles.isPending && <Spinner />} Save roles
            </button>
            {current.lockedUntil && (
              <button type="button" className="btn btn-line" disabled={busy} onClick={() => unlock.mutate()}>
                {unlock.isPending && <Spinner />} Unlock account
              </button>
            )}
            {!isMe && (
              <button
                type="button"
                className={`btn ${user.status === 'ACTIVE' ? 'btn-line border-loss text-loss [background-image:linear-gradient(var(--color-loss),var(--color-loss))]' : 'btn-line'}`}
                disabled={busy}
                onClick={() => toggleStatus.mutate()}
              >
                {toggleStatus.isPending && <Spinner />} {user.status === 'ACTIVE' ? 'Disable account' : 'Enable account'}
              </button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}
