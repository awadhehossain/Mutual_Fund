import { Link } from 'react-router';
import { motion, useReducedMotion } from 'motion/react';
import { StatusBadge } from '../../../components/ui';
import { EASE } from '../../../components/Motion';
import { formatDate, formatMoney } from '../../../lib/format';

export const CATEGORY_OPTIONS = [
  ['SME', 'Small business'],
  ['AGRICULTURE', 'Agriculture'],
  ['RENEWABLE_ENERGY', 'Renewable energy'],
  ['INFRASTRUCTURE', 'Infrastructure'],
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORY_OPTIONS);

export const DOC_TYPE_OPTIONS = [
  ['PROPOSAL', 'Project proposal'],
  ['FINANCIALS', 'Financial statements'],
  ['LICENSE', 'Licence or permit'],
  ['OTHER', 'Other'],
];
export const DOC_TYPE_LABEL = Object.fromEntries(DOC_TYPE_OPTIONS);

/** Whole taka for display: "Tk 2,500,000". */
export const tk = (v) => formatMoney(v);

/** Status chip; an approved campaign reads "Opens <date>" to the public. */
export function CampaignStatus({ campaign, publicView = false }) {
  if (publicView && campaign.status === 'APPROVED') return <StatusBadge status="SUBMITTED" label={campaign.startDate ? `Opens ${formatDate(campaign.startDate)}` : 'Opens soon'} />;
  return <StatusBadge status={campaign.status} />;
}

/**
 * The subscription strip: an engraved bar that fills with brass as contributions are recorded.
 * Quarter marks are printed on the strip; the fill animates when the amount changes.
 */
export function ProgressStrip({ pct, size = 'md', label }) {
  const reduce = useReducedMotion();
  const shown = Math.max(0, Math.min(100, Number(pct) || 0));
  const h = size === 'lg' ? 'h-5' : 'h-3';
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown)}
      aria-label={label || 'Share of the target recorded'}
      className={`relative ${h} overflow-hidden rounded-full border border-[#9fb6a8] bg-[repeating-linear-gradient(115deg,#e6ede4_0_3px,#dbe5dc_3px_4px)]`}
    >
      <motion.div
        className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(180deg,#ecd08a,#d2a646_55%,#b8892a)] shadow-[inset_0_-1px_0_rgb(92_66_11/0.35)]"
        initial={reduce ? false : { width: 0 }}
        animate={{ width: `${shown}%` }}
        transition={{ duration: reduce ? 0 : 0.9, ease: EASE }}
      >
        <span className="absolute inset-0 rounded-full bg-[repeating-linear-gradient(115deg,transparent_0_5px,rgb(255_255_255/0.22)_5px_6px)]" />
      </motion.div>
      {[25, 50, 75].map((m) => (
        <span key={m} aria-hidden="true" className="absolute inset-y-0 w-px bg-ink/20" style={{ left: `${m}%` }} />
      ))}
    </div>
  );
}

/** "12 days left", "Last day", "Closed 3 Dec 2026"… */
export function timingText(c) {
  if (c.status === 'OPEN') {
    if (c.daysLeft === 0) return 'Last day';
    return `${c.daysLeft} day${c.daysLeft === 1 ? '' : 's'} left`;
  }
  if (c.status === 'APPROVED') return c.startDate ? `Opens ${formatDate(c.startDate)}` : 'Opens soon';
  if (['FUNDED', 'UNSUCCESSFUL', 'COMPLETED'].includes(c.status)) return `Closed ${formatDate(c.endDate)}`;
  return c.endDate ? `Deadline ${formatDate(c.endDate)}` : '';
}

export function CampaignCard({ c }) {
  return (
    <article className="cert group relative flex flex-col p-5 transition-colors hover:border-note/60">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="chip chip-soft">{c.categoryName || CATEGORY_LABEL[c.categoryCode]}</span>
        {c.dataProvenance === 'SAMPLE' && <span className="chip chip-open">Sample</span>}
        {c.status !== 'OPEN' && <CampaignStatus campaign={c} publicView />}
      </div>
      <h3 className="mt-3 text-xl leading-snug">
        <Link to={`/campaigns/${c.id}`} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-focus-within:underline">
          {c.title}
        </Link>
      </h3>
      <p className="mt-1 text-sm text-muted">
        {c.organizationName}
        {c.district ? `, ${c.district}` : ''}
      </p>
      <p className="mt-3 line-clamp-2 text-sm text-ink/80">{c.summary}</p>
      <div className="mt-auto pt-5">
        <ProgressStrip pct={c.progressPct} label={`${c.progressPct}% of the target recorded`} />
        <div className="mt-2.5 flex items-baseline justify-between gap-3 text-sm">
          <span>
            <span className="num font-display text-lg text-ink">{tk(c.raisedBdt)}</span>
            <span className="text-muted"> of {tk(c.targetAmountBdt)}</span>
          </span>
          <span className="num shrink-0 text-muted">{timingText(c)}</span>
        </div>
      </div>
    </article>
  );
}

/** The two rules every investor should see before contributing. */
export function SimulationNote({ className = '' }) {
  return (
    <p className={`text-sm text-ink/75 ${className}`}>
      <strong className="text-ink">Simulation only.</strong> Contributions are recorded on FundBridge, but no money moves. Campaigns are
      all-or-nothing: if the target is not reached by the deadline, nothing is released.
    </p>
  );
}
