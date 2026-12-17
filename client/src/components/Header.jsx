import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { CompareCount } from '../features/funds/components/CompareControls';
import { useAuth } from '../features/auth/AuthContext';
import { Logo } from './Guilloche';
import { EASE, SPRING } from './Motion';
import { ROLE_LABEL } from './ui';

const NAV = [
  { to: '/', label: 'Home', end: true, className: 'hidden sm:flex' },
  { to: '/funds', label: 'Funds' },
  { to: '/compare', label: 'Compare', badge: true },
  { to: '/campaigns', label: 'Crowdfunding', short: 'Projects' },
];

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

function AccountMenu() {
  const { user, hasRole, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const item = 'block rounded-md px-3 py-2 text-sm text-ink transition-colors hover:bg-paper-2';
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full py-1 pl-1 pr-1 text-sm font-semibold text-mint transition-colors hover:text-white md:pr-3"
      >
        <span
          aria-hidden="true"
          className="grid h-9 w-9 place-items-center rounded-full border border-[#9c7419] bg-[radial-gradient(circle_at_35%_30%,#f6e1a1,#d9b154_55%,#b38724)] text-[13px] font-bold text-[#5c420b]"
        >
          {initials(user.fullName)}
        </span>
        <span className="hidden max-w-[9rem] truncate md:inline">{user.fullName.split(' ')[0]}</span>
        <span className="sr-only">Account menu</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18, ease: EASE }}
            className="cert absolute right-0 top-12 z-50 w-64 origin-top-right p-2 shadow-[0_18px_40px_-16px_rgb(12_58_47/0.6)]"
          >
            <div className="border-b border-line px-3 pb-2 pt-1">
              <p className="truncate font-semibold">{user.fullName}</p>
              <p className="truncate text-xs text-muted">{user.email}</p>
              <p className="mt-1 text-xs text-note">{user.roles.map((r) => ROLE_LABEL[r]).join(', ')}</p>
            </div>
            <nav className="py-1" aria-label="Account">
              <Link to="/dashboard" className={item}>
                Dashboard
              </Link>
              <Link to="/account" className={item}>
                Account settings
              </Link>
              {hasRole('INVESTOR') && (
                <>
                  <Link to="/portfolio" className={item}>
                    Portfolio
                  </Link>
                  <Link to="/watchlist" className={item}>
                    Watchlist
                  </Link>
                  <Link to="/contributions" className={item}>
                    My contributions
                  </Link>
                </>
              )}
              {hasRole('ORGANIZER') && (
                <Link to="/organizer" className={item}>
                  My campaigns
                </Link>
              )}
              {(hasRole('FUND_MANAGER') || hasRole('ADMIN')) && (
                <Link to="/manage" className={item}>
                  Manage funds
                </Link>
              )}
              {hasRole('ADMIN') && (
                <>
                  <Link to="/admin/review" className={item}>
                    Review queue
                  </Link>
                  <Link to="/admin/campaigns" className={item}>
                    Campaign review
                  </Link>
                  <Link to="/admin/requests" className={item}>
                    Investment requests
                  </Link>
                  <Link to="/admin/users" className={item}>
                    Users and roles
                  </Link>
                  <Link to="/admin/audit" className={item}>
                    Audit log
                  </Link>
                </>
              )}
            </nav>
            <button
              type="button"
              className="block w-full rounded-md border-t border-line px-3 py-2 text-left text-sm font-semibold text-loss hover:bg-[#fdeceb]"
              onClick={async () => {
                await logout();
                navigate('/');
              }}
            >
              Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Header() {
  const { status } = useAuth();
  const { pathname } = useLocation();
  const next = pathname === '/' || ['/login', '/register'].includes(pathname) ? '' : `?next=${encodeURIComponent(pathname)}`;
  return (
    <header className="sticky top-0 z-50 bg-deep/95 text-paper shadow-[0_1px_0_rgb(233_205_132/0.25)] backdrop-blur supports-[backdrop-filter]:bg-deep/85">
      <div className="wrap flex h-16 items-center gap-2 sm:gap-5">
        <Link to="/" className="mr-auto flex items-center gap-2.5 rounded-lg" aria-label="FundBridge home">
          <Logo />
          <span className="hidden font-display text-[1.35rem] tracking-tight text-[#f3ead0] sm:inline">FundBridge</span>
        </Link>
        <nav aria-label="Main">
          <ul className="flex items-center gap-0.5 sm:gap-1">
            {NAV.map((item) => (
              <li key={item.to} className={item.className}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `relative flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-sm font-semibold transition-colors sm:px-3 ${
                      isActive ? 'text-brass-2' : 'text-mint/85 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {item.short ? (
                        <>
                          <span className="sm:hidden">{item.short}</span>
                          <span className="hidden sm:inline">{item.label}</span>
                        </>
                      ) : (
                        item.label
                      )}
                      {item.badge && <CompareCount />}
                      {isActive && <motion.span layoutId="nav-underline" transition={SPRING} className="absolute inset-x-2 -bottom-[13px] h-[3px] rounded-full bg-brass" />}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex min-w-9 items-center gap-2">
          {status === 'signedIn' && <AccountMenu />}
          {status === 'signedOut' && (
            <>
              <Link to={`/login${next}`} className="btn btn-ghost btn-sm">
                Sign in
              </Link>
              <Link to="/register" className="btn btn-brass btn-sm hidden md:inline-flex">
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
