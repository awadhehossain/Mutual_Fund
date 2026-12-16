import { motion } from 'motion/react';
import { useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { useToggleWatch, useWatchlist } from './watchlist';

/**
 * Star button to follow a fund. Guests are sent to sign in first; accounts without the investor
 * role don't see it at all.
 */
export default function WatchButton({ fund, tone = 'paper', className = '' }) {
  const { status, hasRole } = useAuth();
  const { data } = useWatchlist();
  const toggle = useToggleWatch();
  const navigate = useNavigate();
  const location = useLocation();
  if (status === 'signedIn' && !hasRole('INVESTOR')) return null;
  const watching = Boolean(data?.some((f) => f.id === fund.id));

  const onClick = () => {
    if (status !== 'signedIn') {
      navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    toggle.mutate({ fund, watching });
  };

  const base = tone === 'deep' ? 'border-brass-2/60 text-brass-2 hover:bg-white/10' : 'border-line text-note hover:border-note hover:bg-mint/40';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={watching}
      title={watching ? 'Remove from your watchlist' : 'Add to your watchlist'}
      className={`btn btn-sm border-[1.5px] ${base} ${className}`}
    >
      <motion.svg
        viewBox="0 0 20 20"
        className="h-4 w-4"
        aria-hidden="true"
        key={watching ? 'on' : 'off'}
        initial={{ scale: watching ? 0.4 : 1, rotate: watching ? -40 : 0 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 500, damping: 18 }}
      >
        <path
          d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"
          fill={watching ? 'var(--color-brass)' : 'none'}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </motion.svg>
      {watching ? 'Watching' : 'Watch'}
      <span className="sr-only"> {fund.name}</span>
    </button>
  );
}
