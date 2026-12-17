import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Rosette } from '../../../components/Guilloche';
import { RoleChips } from '../../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { getOverview } from '../../admin/adminApi';
import { getReviewCounts } from '../../manage/manageApi';
import { useWatchlist } from '../../watchlist/watchlist';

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
  const counts = useQuery({ queryKey: ['admin-review-counts'], queryFn: getReviewCounts });
  const waiting = counts.data ? counts.data.pendingNav + counts.data.fundsWaiting : null;
  const count = (role) => data?.roleCounts.find((r) => r.role === role)?.count ?? '–';
  return (
    <RoleCard
      title="Administration"
      actions={
        <>
          <Link to="/admin/review" className="btn btn-brass btn-sm">
            Review queue{waiting ? ` (${waiting})` : ''}
          </Link>
          <Link to="/admin/campaigns" className="btn btn-line btn-sm">
            Campaign review
          </Link>
          <Link to="/admin/requests" className="btn btn-line btn-sm">
            Investment requests
          </Link>
          <Link to="/admin/complaints" className="btn btn-line btn-sm">
            Complaints
          </Link>
          <Link to="/admin/users" className="btn btn-line btn-sm">
            Users and roles
          </Link>
          <Link to="/admin/audit" className="btn btn-line btn-sm">
            Audit log
          </Link>
        </>
      }
    >
      <p>
        {waiting ? `${counts.data.pendingNav} NAV values and ${counts.data.fundsWaiting} funds are waiting for your review. ` : 'Nothing is waiting for review. '}
        Grant roles, approve NAVs, publish funds, review crowdfunding campaigns and investment requests, and read the audit log.
      </p>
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

function WatchCount() {
  const { data } = useWatchlist();
  if (!data) return null;
  return <p className="mt-2 text-sm">{data.length ? `${data.length} fund${data.length === 1 ? '' : 's'} on your watchlist.` : 'Your watchlist is empty.'}</p>;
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
                <Link to="/watchlist" className="btn btn-line btn-sm">
                  Watchlist
                </Link>
                <Link to="/compare" className="btn btn-line btn-sm">
                  Compare funds
                </Link>
                <Link to="/portfolio" className="btn btn-line btn-sm">
                  Portfolio
                </Link>
                <Link to="/campaigns" className="btn btn-line btn-sm">
                  Crowdfunding
                </Link>
                <Link to="/contributions" className="btn btn-line btn-sm">
                  My contributions
                </Link>
                <Link to="/experts" className="btn btn-line btn-sm">
                  Talk to an expert
                </Link>
              </>
            }
          >
            <p>
              Look through Bangladeshi mutual funds with their published NAVs, follow the ones you like and compare up to four side by side. You
              can also record simulated contributions to approved crowdfunding campaigns, simulate investment requests and follow your simulated portfolio.
            </p>
            <WatchCount />
          </RoleCard>
        )}
        {hasRole('FUND_MANAGER') && (
          <RoleCard
            title="Fund manager"
            actions={
              <>
                <Link to="/manage" className="btn btn-brass btn-sm">
                  Manage funds
                </Link>
                <Link to="/manage/funds/new" className="btn btn-line btn-sm">
                  New fund
                </Link>
              </>
            }
          >
            <p>
              You manage funds for <strong>{user.amcName || 'no AMC yet'}</strong>: edit details, send NAVs for approval, upload fact sheets and
              record dividends.
            </p>
          </RoleCard>
        )}
        {hasRole('ORGANIZER') && (
          <RoleCard
            title="Project organizer"
            actions={
              <>
                <Link to="/organizer" className="btn btn-brass btn-sm">
                  My campaigns
                </Link>
                <Link to="/organizer/campaigns/new" className="btn btn-line btn-sm">
                  New campaign
                </Link>
              </>
            }
          >
            <p>Write a crowdfunding campaign, attach the proposal and submit it for review. Once it is approved you can post updates for investors.</p>
          </RoleCard>
        )}
        {hasRole('EXPERT') && (
          <RoleCard
            title="Financial expert"
            actions={
              <>
                <Link to="/expert" className="btn btn-brass btn-sm">
                  Profile and free times
                </Link>
                <Link to="/consultations" className="btn btn-line btn-sm">
                  Consultations
                </Link>
              </>
            }
          >
            <p>Keep your profile and free times up to date, confirm requests and message the investors who booked you. Sessions are educational only.</p>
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
