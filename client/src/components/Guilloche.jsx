import { useMemo } from 'react';

/*
  Guilloche rosettes: the engraved circular patterns printed on banknotes and share certificates.
  Each ring is a hypotrochoid (a point on a small circle rolling inside a big one). A few rings with
  slightly different settings, drawn in hairlines, give the engraved look. Paths are computed once.
*/

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** Path data for one hypotrochoid ring centred on (cx, cy). R and r must be whole numbers. */
export function hypotrochoid({ cx = 0, cy = 0, R, r, d, scale = 1, steps = 900, rotate = 0 }) {
  const turns = r / gcd(R, r);
  const tMax = 2 * Math.PI * turns;
  const k = (R - r) / r;
  let out = '';
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * tMax;
    const x0 = (R - r) * Math.cos(t) + d * Math.cos(k * t);
    const y0 = (R - r) * Math.sin(t) - d * Math.sin(k * t);
    const x = x0 * Math.cos(rotate) - y0 * Math.sin(rotate);
    const y = x0 * Math.sin(rotate) + y0 * Math.cos(rotate);
    out += `${i ? 'L' : 'M'}${(cx + x * scale).toFixed(1)} ${(cy + y * scale).toFixed(1)}`;
  }
  return `${out}Z`;
}

const PRESETS = {
  // R, r, d sets chosen by eye; each closes after r/gcd(R, r) turns.
  medallion: [
    { R: 96, r: 36, d: 52 },
    { R: 96, r: 36, d: 44, rotate: Math.PI / 24 },
    { R: 90, r: 50, d: 30 },
    { R: 80, r: 28, d: 40, rotate: Math.PI / 14 },
  ],
  small: [
    { R: 60, r: 22, d: 30 },
    { R: 60, r: 22, d: 24, rotate: Math.PI / 22 },
  ],
};

/**
 * A rosette sized to `size` px. `tone` picks stroke colours that read on paper or on the dark note.
 * Decorative only, so it is hidden from screen readers.
 */
export function Rosette({ size = 120, preset = 'medallion', tone = 'paper', strokeWidth, className = '', spin = false }) {
  const rings = useMemo(() => {
    const set = PRESETS[preset];
    const maxReach = Math.max(...set.map((p) => p.R - p.r + p.d));
    return set.map((p) => hypotrochoid({ ...p, scale: 48 / maxReach, steps: preset === 'small' ? 520 : 900 }));
  }, [preset]);
  const colors = tone === 'deep' ? ['#e9cd84', '#cfe6da', '#e9cd84', '#9cc9b4'] : ['#1b5e4b', '#2d7a63', '#85600f', '#1b5e4b'];
  return (
    <svg viewBox="-50 -50 100 100" width={size} height={size} className={className} aria-hidden="true" focusable="false">
      <g className={spin ? 'spin-slow' : undefined} fill="none" strokeWidth={strokeWidth ?? (preset === 'small' ? 0.55 : 0.32)}>
        {rings.map((d, i) => (
          <path key={i} d={d} stroke={colors[i % colors.length]} strokeOpacity={tone === 'deep' ? 0.55 : 0.5} />
        ))}
      </g>
    </svg>
  );
}

/** Wavy double band, like the printed border of a note. Spans its container's width. */
export function WaveBand({ className = '', tone = 'deep' }) {
  const d = useMemo(() => {
    const waves = [];
    for (let k = 0; k < 4; k += 1) {
      let s = '';
      for (let x = 0; x <= 400; x += 2) {
        const y = 6 + 4 * Math.sin((x / 400) * Math.PI * 16 + (k * Math.PI) / 2);
        s += `${x ? 'L' : 'M'}${x} ${y.toFixed(2)}`;
      }
      waves.push(s);
    }
    return waves;
  }, []);
  const stroke = tone === 'deep' ? '#e9cd84' : '#1b5e4b';
  return (
    <svg viewBox="0 0 400 12" preserveAspectRatio="none" className={className} aria-hidden="true" focusable="false">
      {d.map((p, i) => (
        <path key={i} d={p} fill="none" stroke={stroke} strokeOpacity={0.45} strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

/** The FundBridge mark: a small rosette inside a coin rim. */
export function Logo({ size = 34 }) {
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <span className="absolute inset-0 rounded-full border-[1.5px] border-brass-2/80 bg-deep-2" />
      <Rosette size={size - 4} preset="small" tone="deep" strokeWidth={0.9} className="relative" />
    </span>
  );
}
