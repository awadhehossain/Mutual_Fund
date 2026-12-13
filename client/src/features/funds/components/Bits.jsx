import { useId, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { formatDate, formatPct, toNumber } from '../../../lib/format';
import { NOT_AVAILABLE, reasonText } from '../../../lib/strings';

/** Shown wherever a value is missing, with the reason on hover/focus. Never a made-up number. */
export function NotAvailable({ reason, className = '' }) {
  return (
    <span className={`text-muted ${className}`} title={reasonText(reason)}>
      {NOT_AVAILABLE}
      <span className="sr-only">: {reasonText(reason)}</span>
    </span>
  );
}

/** A percentage with ▲ / ▼ and colour, so the direction isn't shown by colour alone. */
export function ReturnValue({ value, reason, className = '', size = 'md' }) {
  const n = toNumber(value);
  if (n === null) return <NotAvailable reason={reason} className={className} />;
  const tone = n > 0 ? 'text-gain' : n < 0 ? 'text-loss' : 'text-ink';
  const arrow = n > 0 ? '▲' : n < 0 ? '▼' : '';
  return (
    <span className={`num inline-flex items-baseline gap-1 font-semibold ${tone} ${size === 'lg' ? 'text-xl' : ''} ${className}`}>
      {arrow && (
        <span aria-hidden="true" className="text-[0.7em]">
          {arrow}
        </span>
      )}
      {formatPct(n)}
    </span>
  );
}

export function MetricValue({ value, format, reason, className = '' }) {
  const text = value === null || value === undefined ? null : format ? format(value) : value;
  if (text === null || text === undefined || text === '') return <NotAvailable reason={reason} className={className} />;
  return <span className={`num ${className}`}>{text}</span>;
}

/** Where a number came from, in a small line under it. */
export function SourceLine({ children, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs text-muted ${className}`}>
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" className="shrink-0">
        <path d="M3 2.5h7l3 3v8H3z M10 2.5v3h3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
      <span>{children}</span>
    </span>
  );
}

export function FundTypeChip({ type }) {
  return type === 'OPEN_END' ? <span className="chip chip-open">Open-end</span> : <span className="chip chip-soft">Closed-end, DSE listed</span>;
}

/** A term with a definition on hover, focus or tap. */
export function GlossaryTerm({ text, children }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        className="cursor-help border-b border-dotted border-current text-left"
        aria-describedby={open ? id : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      >
        {children}
      </button>
      <AnimatePresence>
        {open && (
          <motion.span
            id={id}
            role="tooltip"
            className="tip left-0 top-full mt-2"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
          >
            {text}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

/**
 * Tiny line of the published NAVs, one dot per published value, so sparse data looks sparse.
 * Colour follows the direction from first to last point.
 */
export function Sparkline({ points, width = 160, height = 44, className = '', label }) {
  const geo = useMemo(() => {
    if (!points || points.length < 2) return null;
    const xs = points.map((p) => Date.parse(p.navDate));
    const ys = points.map((p) => Number(p.navValue));
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const pad = 4;
    const sx = (x) => pad + ((x - x0) / (x1 - x0 || 1)) * (width - pad * 2);
    const sy = (y) => height - pad - ((y - y0) / (y1 - y0 || 1)) * (height - pad * 2);
    const pts = points.map((_, i) => [sx(xs[i]), sy(ys[i])]);
    return { pts, d: pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(''), up: ys[ys.length - 1] >= ys[0] };
  }, [points, width, height]);
  if (!geo) return <div className={`text-xs text-muted ${className}`} style={{ height }}>Not enough NAV history to draw</div>;
  const color = geo.up ? 'var(--color-gain)' : 'var(--color-loss)';
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" className={className} role="img" aria-label={label}>
      <path d={geo.d} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {geo.pts.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === geo.pts.length - 1 ? 2.6 : 1.6} fill={i === geo.pts.length - 1 ? color : '#fbfcf9'} stroke={color} strokeWidth="1" />
      ))}
    </svg>
  );
}

export function SkeletonBlock({ className = '' }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function ErrorState({ error, onRetry, title = 'Something went wrong' }) {
  return (
    <div role="alert" className="cert flex flex-col items-start gap-3 p-5">
      <h3 className="text-lg">{title}</h3>
      <p className="text-sm text-muted">{error?.message || 'The request failed.'}</p>
      {onRetry && (
        <button type="button" className="btn btn-line btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export const asOf = (date) => (date ? `as of ${formatDate(date)}` : '');
