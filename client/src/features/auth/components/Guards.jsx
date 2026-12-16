import { Link, Navigate, useLocation } from 'react-router';
import { PageShell } from '../../../components/Motion';
import { Spinner } from '../../../components/ui';
import { useAuth } from '../AuthContext';

/*
  Route guards only decide what the browser shows. The API checks the token and the roles on
  every request, so hiding a page is never the security boundary.
*/

function Checking() {
  return (
    <div className="wrap grid min-h-[50vh] place-items-center text-muted" aria-busy="true">
      <span className="flex items-center gap-2">
        <Spinner /> Checking your session
      </span>
    </div>
  );
}

export function RequireAuth({ children }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Checking />;
  if (status !== 'signedIn') {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return children;
}

export function RequireRole({ role, roles, children }) {
  const { status, hasRole } = useAuth();
  if (status === 'loading') return <Checking />;
  if (!(roles || [role]).some((r) => hasRole(r))) {
    return (
      <PageShell className="wrap max-w-xl py-16">
        <div className="cert p-8">
          <h1 className="text-3xl">You don&rsquo;t have access to this page</h1>
          <p className="mt-2 text-muted">It needs a role your account doesn&rsquo;t have. An administrator can grant roles.</p>
          <Link to="/dashboard" className="btn btn-brass mt-6">
            Go to your dashboard
          </Link>
        </div>
      </PageShell>
    );
  }
  return children;
}

/** For sign-in and register pages: someone already signed in goes to their dashboard. */
export function GuestOnly({ children }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Checking />;
  if (status === 'signedIn') {
    const next = new URLSearchParams(location.search).get('next');
    return <Navigate to={next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard'} replace />;
  }
  return children;
}
