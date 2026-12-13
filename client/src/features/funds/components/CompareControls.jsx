import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Link, useLocation } from 'react-router';
import { MAX_COMPARE, useCompareSelection } from '../context/CompareContext';
import { EASE, SPRING } from '../../../components/Motion';

/**
 * Add / remove a fund from the comparison. When a fund is added, a coin flies from the button to
 * the Compare link in the header, so it's clear where the fund went.
 */
export function CompareButton({ fund, size = 'sm', className = '' }) {
  const { isSelected, toggle, launch } = useCompareSelection();
  const reduce = useReducedMotion();
  const selected = isSelected(fund.id);
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`btn btn-line ${size === 'sm' ? 'btn-sm' : ''} ${className}`}
      onClick={(e) => {
        const adding = !selected;
        const ok = toggle(fund);
        if (adding && ok && !reduce) launch(e.currentTarget.getBoundingClientRect());
      }}
    >
      <span aria-hidden="true" className="relative inline-block h-4 w-4">
        <svg viewBox="0 0 16 16" className="h-4 w-4">
          {selected ? (
            <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          )}
        </svg>
      </span>
      {selected ? 'In comparison' : 'Compare'}
      <span className="sr-only"> {fund.name}</span>
    </button>
  );
}

/** Renders the flying coins. Lives once, at the app root. */
export function CoinFlights() {
  const { flights, land } = useCompareSelection();
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[70]">
      {flights.map((f) => {
        const target = document.getElementById('compare-target')?.getBoundingClientRect();
        const tx = target ? target.left + target.width / 2 - f.x : 0;
        const ty = target ? target.top + target.height / 2 - f.y : -f.y;
        return (
          <motion.span
            key={f.id}
            className="absolute grid h-7 w-7 place-items-center rounded-full border border-[#9c7419] bg-[radial-gradient(circle_at_35%_30%,#f6e1a1,#d9b154_55%,#b38724)] text-[13px] font-bold text-[#5c420b] shadow-md"
            style={{ left: f.x - 14, top: f.y - 14, fontFamily: 'var(--font-bangla)' }}
            initial={{ x: 0, y: 0, scale: 0.6, opacity: 0 }}
            animate={{ x: [0, tx * 0.45, tx], y: [0, Math.min(ty, 0) - 90, ty], scale: [0.6, 1.15, 0.5], opacity: [0, 1, 1] }}
            transition={{ duration: 0.75, ease: EASE, times: [0, 0.45, 1] }}
            onAnimationComplete={() => land(f.id)}
          >
            ৳
          </motion.span>
        );
      })}
    </div>
  );
}

/** Count badge on the header's Compare link; it bounces when the count changes. */
export function CompareCount({ dark = true }) {
  const { items } = useCompareSelection();
  return (
    <motion.span
      id="compare-target"
      key={items.length}
      initial={{ scale: items.length ? 1.6 : 1 }}
      animate={{ scale: 1 }}
      transition={SPRING}
      className={`num grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-xs font-bold ${
        items.length ? 'bg-brass text-ink' : dark ? 'bg-white/15 text-white/70' : 'bg-paper-2 text-muted'
      }`}
    >
      {items.length}
      <span className="sr-only"> funds selected for comparison</span>
    </motion.span>
  );
}

/** Bottom dock listing the picked funds, with a button to open the comparison. */
export function CompareDock() {
  const { items, remove, clear, message, dismissMessage } = useCompareSelection();
  const { pathname } = useLocation();
  const show = items.length > 0 && !pathname.startsWith('/compare');
  const ids = items.map((f) => f.id).join(',');
  return (
    <AnimatePresence>
      {show && (
        <motion.aside
          aria-label="Funds picked for comparison"
          className="fixed inset-x-0 bottom-3 z-40 px-3"
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={SPRING}
        >
          <div className="cert-deep mx-auto flex max-w-4xl flex-wrap items-center gap-2 px-4 py-3 shadow-[0_18px_40px_-16px_rgb(12_58_47/0.8)]">
            <span className="mr-1 text-sm font-semibold text-brass-2">
              Comparing <span className="num">{items.length}</span> of {MAX_COMPARE}
            </span>
            <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5">
              <AnimatePresence initial={false}>
                {items.map((f) => (
                  <motion.li
                    key={f.id}
                    layout
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    className="flex max-w-[15rem] items-center gap-1 rounded-lg bg-white/10 py-0.5 pl-2.5 pr-1 text-sm text-white"
                  >
                    <span className="truncate">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => remove(f.id)}
                      className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-white/70 transition hover:bg-white/15 hover:text-white"
                      aria-label={`Remove ${f.name} from comparison`}
                    >
                      ×
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
            <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>
              Clear
            </button>
            {items.length >= 2 ? (
              <Link to={`/compare?ids=${ids}`} className="btn btn-brass btn-sm">
                Compare {items.length} funds
              </Link>
            ) : (
              <span className="text-sm text-white/70">Pick one more fund</span>
            )}
            {message && (
              <p role="status" className="w-full text-sm text-brass-2">
                {message}{' '}
                <button type="button" className="underline" onClick={dismissMessage}>
                  OK
                </button>
              </p>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
