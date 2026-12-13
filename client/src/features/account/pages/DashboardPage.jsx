import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Rosette } from '../../../components/Guilloche';
import { RoleChips } from '../../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { getOverview } from '../../admin/adminApi';

/** One card per role the user holds, listing only tools that exist today. */
function RoleCard({ title, children, actions }) {
  return (
    <section className="cert flex flex-col p-6">
      <h2 className="text-2xl">{title}</h2>
      <div className="mt-2 flex-1 text-ink/80">{children}</div>
      {actions && <div className="mt-5 flex flex-wrap gap-2">{actions}</div>}
    </section>
  );
}

function AdminCard() {
  const { data } = useQuery({ queryKey: ['admin-overview'], queryFn: getOverview });
  const count = (role) => data?.roleCounts.find((r) => r.role === role)?.count ?? '–';
  return (
    <RoleCard
      title="Administration"
      actions={
        <>
          <Link to="/admin/users" className="btn btn-brass btn-sm">
            Users and roles
          </Link>
          <Link to="/admin/audit" className="btn btn-line btn-sm">
            Audit log
          </Link>
        </>
      }
    >
      <p>Grant roles, lock or disable accounts, and read the record of every privileged action.</p>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[
          ['Investors', 'INVESTOR'],
          ['Fund managers', 'FUND_MANAGER'],
          ['Organizers', 'ORGANIZER'],
        ].map(([label, role]) => (
          <div key={role} className="rounded-lg bg-paper-2/70 p-2">
            <dd className="num font-display text-2xl">{count(role)}</dd>
            <dt className="text-xs text-muted">{label}</dt>
          </div>
        ))}
      </dl>
    </RoleCard>
  );
}

export default function DashboardPage() {
  const { user, hasRole } = useAuth();
  return (
    <PageShell className="wrap pb-24 pt-8 sm:pt-12">
      <header className="relative mb-8 flex flex-wrap items-end gap-6">
        <div className="mr-auto">
          <h1 className="text-4xl sm:text-5xl">Hello, {user.fullName.split(' ')[0]}</h1>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-ink/75">
            Signed in as {user.email} <RoleChips roles={user.roles} />
          </p>
        </div>
        <Rosette size={110} className="hidden opacity-70 sm:block" />
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        {hasRole('ADMIN') && <AdminCard />}
        {hasRole('INVESTOR') && (
          <RoleCard
            title="Investing"
            actions={
              <>
                <Link to="/funds" className="btn btn-brass btn-sm">
                  Browse funds
                </Link>
                <Link to="/compare" className="btn btn-line btn-sm">
                  Compare funds
                </Link>
              </>
            }
          >
            <p>Look through 16 Bangladeshi mutual funds with their published NAVs, and compare up to four side by side.</p>
          </RoleCard>
        )}
        {hasRole('FUND_MANAGER') && (
          <RoleCard
            title="Fund manager"
            actions={
              <Link to={`/funds?amc=${encodeURIComponent(user.amcName || '')}`} className="btn btn-line btn-sm">
                See your AMC’s funds
              </Link>
            }
          >
            <p>
              You manage funds for <strong>{user.amcName || 'no AMC yet'}</strong>. The screens to edit funds, submit NAVs and upload fact
              sheets come in Part 2; the API for them already checks your AMC.
            </p>
          </RoleCard>
        )}
        {hasRole('ORGANIZER') && (
          <RoleCard title="Project organizer">
            <p>Creating and submitting crowdfunding campaigns comes in Part 3. Your account already has the organizer role.</p>
          </RoleCard>
        )}
        {hasRole('EXPERT') && (
          <RoleCard title="Financial expert">
            <p>Your profile, availability and consultation bookings come in Part 5. Your account already has the expert role.</p>
          </RoleCard>
        )}
        <RoleCard
          title="Your account"
          actions={
            <Link to="/account" className="btn btn-line btn-sm">
              Account settings
            </Link>
          }
        >
          <p>Change your name, mobile number or password.</p>
        </RoleCard>
      </div>
    </PageShell>
  );
}
