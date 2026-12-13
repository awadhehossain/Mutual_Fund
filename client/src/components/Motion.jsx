import { motion, useReducedMotion } from 'motion/react';
import { Rosette } from './Guilloche';

// Shared motion settings, so every animation in the app feels the same.
export const EASE = [0.22, 1, 0.36, 1];
export const SPRING = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 };

const shell = { initial: {}, enter: {}, exit: {} };

const content = {
  initial: { opacity: 0, y: 18 },
  enter: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE, delay: 0.18 } },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2, ease: 'easeIn' } },
};

// The page-change curtain: a green note panel rises from the bottom over the old page,
// then lifts away upward to show the new one. Fixed to the viewport, outside the fading content.
const curtain = {
  initial: { scaleY: 1, originY: 0 },
  enter: { scaleY: 0, originY: 0, transition: { duration: 0.5, ease: EASE, delay: 0.05 } },
  exit: { scaleY: 1, originY: 1, transition: { duration: 0.32, ease: [0.65, 0, 0.35, 1] } },
};
const curtainMark = {
  initial: { opacity: 1, scale: 1 },
  enter: { opacity: 0, scale: 0.9, transition: { duration: 0.2 } },
  exit: { opacity: [0, 1], scale: [0.9, 1], transition: { duration: 0.32 } },
};

/** Wraps a whole page so route changes play the curtain transition. */
export function PageShell({ children, className = '' }) {
  const reduce = useReducedMotion();
  return (
    <motion.div variants={shell} initial="initial" animate="enter" exit="exit">
      {!reduce && (
        <motion.div
          variants={curtain}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[60] grid place-items-center bg-deep"
          style={{ originY: 0 }}
        >
          <motion.div variants={curtainMark}>
            <Rosette size={120} tone="deep" strokeWidth={0.5} />
          </motion.div>
        </motion.div>
      )}
      <motion.main id="main" variants={content} className={className}>
        {children}
      </motion.main>
    </motion.div>
  );
}

/** Segmented buttons with a pill that slides to the chosen option. `layoutId` must be unique on the page. */
export function Segmented({ options, value, onChange, layoutId, ariaLabel, className = '' }) {
  return (
    <div role="group" aria-label={ariaLabel} className={`relative inline-flex flex-wrap gap-0.5 rounded-xl border border-line bg-paper-2/70 p-1 ${className}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            data-ripple
            aria-pressed={active}
            disabled={o.disabled}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={`num relative z-0 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${
              active ? 'text-paper' : 'text-muted hover:text-ink'
            }`}
          >
            {active && <motion.span layoutId={layoutId} transition={SPRING} className="absolute inset-0 -z-10 rounded-lg bg-note" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
