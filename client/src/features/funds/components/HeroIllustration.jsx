import { motion, useReducedMotion } from 'motion/react';
import { Rosette, WaveBand } from '../../../components/Guilloche';

/*
  The front-page picture: how a mutual fund works, drawn as a taka note.
  Investors' money (coins) flows into one pool (the rosette medallion), the pool is invested in
  shares, bonds and deposits, and each unit's value is the NAV formula along the bottom.
  Coins keep flowing slowly; with reduced motion everything is drawn still.
*/

const POOL = { x: 300, y: 228 };
const COINS = [70, 150, 230, 310, 390].map((y) => ({ x: 74, y }));
const HOLDINGS = [
  { y: 112, label: 'Shares', icon: 'shares' },
  { y: 228, label: 'Bonds', icon: 'bonds' },
  { y: 344, label: 'Deposits', icon: 'bank' },
];

const inflow = (c) => `M${c.x + 24} ${c.y} C ${c.x + 110} ${c.y}, ${POOL.x - 150} ${POOL.y + (c.y - POOL.y) * 0.25}, ${POOL.x - 96} ${POOL.y + (c.y - POOL.y) * 0.18}`;
const outflow = (h) => `M${POOL.x + 96} ${POOL.y + (h.y - POOL.y) * 0.18} C ${POOL.x + 140} ${POOL.y + (h.y - POOL.y) * 0.3}, 410 ${h.y}, 452 ${h.y}`;

function Coin({ x, y, r = 22 }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="url(#coin)" stroke="#9c7419" strokeWidth="1.2" />
      <circle cx={x} cy={y} r={r - 5} fill="none" stroke="#9c7419" strokeOpacity="0.55" strokeWidth="0.8" strokeDasharray="1.5 2" />
      <text x={x} y={y + 7} textAnchor="middle" fontSize={r * 0.95} fontWeight="700" fill="#5c420b" style={{ fontFamily: 'var(--font-bangla)' }}>
        ৳
      </text>
    </g>
  );
}

function HoldingIcon({ kind, x, y }) {
  const s = { fill: 'none', stroke: '#e9cd84', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' };
  if (kind === 'shares') {
    return (
      <g {...s}>
        <path d={`M${x - 11} ${y + 9} V${y - 2} M${x - 3} ${y + 9} V${y - 8} M${x + 5} ${y + 9} V${y + 1} M${x + 13} ${y + 9} V${y - 12}`} />
        <path d={`M${x - 14} ${y + 12} H${x + 16}`} strokeOpacity="0.6" />
      </g>
    );
  }
  if (kind === 'bonds') {
    return (
      <g {...s}>
        <rect x={x - 11} y={y - 13} width="22" height="26" rx="2" />
        <path d={`M${x - 6} ${y - 6} H${x + 6} M${x - 6} ${y - 1} H${x + 6}`} />
        <circle cx={x + 3} cy={y + 7} r="3.5" />
      </g>
    );
  }
  return (
    <g {...s}>
      <path d={`M${x - 14} ${y - 4} L${x} ${y - 13} L${x + 14} ${y - 4} Z`} />
      <path d={`M${x - 9} ${y - 1} V${y + 9} M${x - 3} ${y - 1} V${y + 9} M${x + 3} ${y - 1} V${y + 9} M${x + 9} ${y - 1} V${y + 9} M${x - 14} ${y + 12} H${x + 14}`} />
    </g>
  );
}

export default function HeroIllustration() {
  const reduce = useReducedMotion();
  const draw = (delay) =>
    reduce
      ? {}
      : { initial: { pathLength: 0, opacity: 0 }, animate: { pathLength: 1, opacity: 1 }, transition: { duration: 1.1, delay, ease: [0.22, 1, 0.36, 1] } };
  const appear = (delay) =>
    reduce ? {} : { initial: { opacity: 0, scale: 0.85 }, animate: { opacity: 1, scale: 1 }, transition: { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] } };

  return (
    <figure className="cert-deep overflow-hidden p-3 sm:p-4">
      <WaveBand className="block h-3 w-full" />
      <svg
        viewBox="0 0 600 470"
        className="block h-auto w-full"
        role="img"
        aria-labelledby="hero-ill-title hero-ill-desc"
      >
        <title id="hero-ill-title">How a mutual fund works</title>
        <desc id="hero-ill-desc">
          Coins from many investors flow into one fund pool. The pool is invested in shares, bonds and deposits. The value of one unit is
          the net asset value: assets minus liabilities, divided by the number of units.
        </desc>
        <defs>
          <radialGradient id="coin" cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor="#f6e1a1" />
            <stop offset="0.55" stopColor="#d9b154" />
            <stop offset="1" stopColor="#b38724" />
          </radialGradient>
          <radialGradient id="pool-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#2d7a63" stopOpacity="0.55" />
            <stop offset="1" stopColor="#0c3a2f" stopOpacity="0" />
          </radialGradient>
          {COINS.map((c, i) => (
            <path key={i} id={`in-${i}`} d={inflow(c)} />
          ))}
        </defs>

        <circle cx={POOL.x} cy={POOL.y} r="150" fill="url(#pool-glow)" />

        {/* money flowing in */}
        {COINS.map((c, i) => (
          <motion.path key={`l${i}`} d={inflow(c)} fill="none" stroke="#e9cd84" strokeOpacity="0.4" strokeWidth="1.2" strokeDasharray="2 5" {...draw(0.3 + i * 0.08)} />
        ))}
        {COINS.map((c, i) => (
          <motion.g key={`c${i}`} style={{ transformOrigin: `${c.x}px ${c.y}px` }} {...appear(0.1 + i * 0.07)}>
            <Coin x={c.x} y={c.y} />
          </motion.g>
        ))}
        {!reduce &&
          COINS.map((c, i) => (
            <g key={`m${i}`}>
              <circle r="6.5" fill="url(#coin)" stroke="#9c7419" strokeWidth="0.8" opacity="0">
                <animateMotion dur="3.6s" begin={`${1.2 + i * 0.7}s`} repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.4 0 0.6 1">
                  <mpath href={`#in-${i}`} />
                </animateMotion>
                <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.1;0.85;1" dur="3.6s" begin={`${1.2 + i * 0.7}s`} repeatCount="indefinite" />
              </circle>
            </g>
          ))}

        {/* the pool */}
        <motion.g {...appear(0.2)} style={{ transformOrigin: `${POOL.x}px ${POOL.y}px` }}>
          <g transform={`translate(${POOL.x - 112} ${POOL.y - 112})`}>
            <Rosette size={224} tone="deep" spin={!reduce} strokeWidth={0.38} />
          </g>
          <circle cx={POOL.x} cy={POOL.y} r="62" fill="#0c3a2f" stroke="#e9cd84" strokeOpacity="0.7" strokeWidth="1.2" />
          <circle cx={POOL.x} cy={POOL.y} r="56" fill="none" stroke="#e9cd84" strokeOpacity="0.35" strokeWidth="0.8" />
          <text x={POOL.x} y={POOL.y - 4} textAnchor="middle" fill="#f3ead0" fontSize="21" style={{ fontFamily: 'var(--font-display)', fontWeight: 560 }}>
            The fund
          </text>
          <text x={POOL.x} y={POOL.y + 18} textAnchor="middle" fill="#cfe6da" fontSize="11.5" style={{ fontFamily: 'var(--font-sans)' }}>
            one shared portfolio
          </text>
        </motion.g>

        {/* invested in */}
        {HOLDINGS.map((h, i) => (
          <motion.path key={`o${i}`} d={outflow(h)} fill="none" stroke="#cfe6da" strokeOpacity="0.45" strokeWidth="1.2" {...draw(0.9 + i * 0.1)} />
        ))}
        {HOLDINGS.map((h, i) => (
          <motion.g key={`h${i}`} style={{ transformOrigin: `510px ${h.y}px` }} {...appear(1.1 + i * 0.1)}>
            <rect x="452" y={h.y - 28} width="118" height="56" rx="10" fill="#124a3c" stroke="#e9cd84" strokeOpacity="0.5" />
            <HoldingIcon kind={h.icon} x={480} y={h.y} />
            <text x="502" y={h.y + 5} fill="#f3ead0" fontSize="14.5" fontWeight="600" style={{ fontFamily: 'var(--font-sans)' }}>
              {h.label}
            </text>
          </motion.g>
        ))}

        {/* column captions */}
        <text x="74" y="438" textAnchor="middle" fill="#cfe6da" fontSize="12" style={{ fontFamily: 'var(--font-sans)' }}>
          Investors
        </text>
        <text x="511" y="402" textAnchor="middle" fill="#cfe6da" fontSize="12" style={{ fontFamily: 'var(--font-sans)' }}>
          Invested in
        </text>

        {/* NAV formula ribbon */}
        <motion.g {...(reduce ? {} : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { delay: 1.5, duration: 0.6 } })}>
          <rect x="150" y="410" width="300" height="44" rx="22" fill="#f3ead0" />
          <text x="300" y="438" textAnchor="middle" fill="#10241d" fontSize="14" style={{ fontFamily: 'var(--font-sans)' }}>
            <tspan fontWeight="700">NAV per unit</tspan>
            <tspan> = (assets − liabilities) ÷ units</tspan>
          </text>
        </motion.g>
      </svg>
      <WaveBand className="block h-3 w-full" />
    </figure>
  );
}
