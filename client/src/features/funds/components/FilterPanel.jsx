import { useEffect, useId, useState } from 'react';
import { motion } from 'motion/react';
import { FUND_TYPE_LABEL, RISK_LABEL } from '../../../lib/format';
import { SkeletonBlock } from './Bits';
import { SPRING } from '../../../components/Motion';

function Section({ title, children }) {
  return (
    <fieldset className="border-t border-line pt-4 first-of-type:border-t-0 first-of-type:pt-0">
      <legend className="mb-2.5 float-left w-full font-display text-[1.02rem] text-ink">{title}</legend>
      <div className="clear-left">{children}</div>
    </fieldset>
  );
}

function CheckList({ title, name, options, selected, onChange, format = (v) => v }) {
  const toggle = (value) => {
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  };
  return (
    <Section title={title}>
      <ul className="space-y-1">
        {options.map((o) => {
          const checked = selected.includes(o.value);
          return (
            <li key={o.value}>
              <label
                className={`flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors duration-200 ${
                  checked ? 'bg-mint/70 text-ink' : 'text-ink/80 hover:bg-paper-2 hover:text-ink'
                }`}
              >
                <input type="checkbox" name={name} className="mt-0.5 h-4 w-4 shrink-0 accent-note" checked={checked} onChange={() => toggle(o.value)} />
                <span className="flex-1 leading-snug">{format(o.value)}</span>
                <span className={`num rounded-full px-1.5 text-xs ${checked ? 'bg-note text-paper' : 'bg-paper-2 text-muted'}`}>{o.count}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** Radio choices that look like a segmented control, with a sliding highlight. */
function ChoiceRow({ title, name, options, value, onChange }) {
  return (
    <Section title={title}>
      <div className="flex flex-wrap gap-0.5 rounded-xl border border-line bg-paper-2/70 p-1">
        {[{ value: '', label: 'Any' }, ...options].map((o) => {
          const checked = value === o.value;
          return (
            <label
              key={o.value || 'any'}
              data-ripple
              className={`relative z-0 flex-1 cursor-pointer whitespace-nowrap rounded-lg px-2 py-1.5 text-center text-[13px] transition-colors duration-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brass ${
                checked ? 'font-semibold text-paper' : 'text-muted hover:text-ink'
              }`}
            >
              {checked && (
                <motion.span
                  layoutId={`${name}-pill`}
                  transition={SPRING}
                  className="absolute inset-0 -z-10 rounded-lg bg-note"
                />
              )}
              <input type="radio" name={name} value={o.value} checked={checked} onChange={() => onChange(o.value)} className="sr-only" />
              {o.label}
            </label>
          );
        })}
      </div>
    </Section>
  );
}

/** A number box that only updates the URL when you leave it or press Enter. */
function NumberField({ label, value, onCommit, placeholder }) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const trimmed = String(draft).trim();
    if (trimmed === String(value)) return;
    if (trimmed === '' || Number.isFinite(Number(trimmed))) onCommit(trimmed);
    else setDraft(value);
  };
  return (
    <label htmlFor={id} className="block text-xs text-muted">
      {label}
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step="any"
        className="field num mt-1"
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  );
}

export default function FilterPanel({ options, isLoading, state, onChange, onClear, activeCount }) {
  if (isLoading || !options) {
    return (
      <div className="space-y-4" aria-busy="true">
        <SkeletonBlock className="h-5 w-24" />
        <SkeletonBlock className="h-28" />
        <SkeletonBlock className="h-12" />
        <SkeletonBlock className="h-28" />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-xl">
          Filters
          {activeCount > 0 && (
            <motion.span
              key={activeCount}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING}
              className="num grid h-5 min-w-5 place-items-center rounded-full bg-brass px-1.5 font-sans text-xs font-bold text-ink"
            >
              {activeCount}
            </motion.span>
          )}
        </h2>
        <button
          type="button"
          onClick={onClear}
          disabled={!activeCount}
          className="rounded-lg px-2 py-1 text-sm font-semibold text-note transition hover:bg-paper-2 disabled:cursor-default disabled:text-muted disabled:hover:bg-transparent"
        >
          Clear all
        </button>
      </div>

      <CheckList title="Category" name="category" options={options.categories} selected={state.category} onChange={(v) => onChange({ category: v })} />

      {options.riskLevels.length > 0 && <ChoiceRow
        title="Risk level"
        name="riskLevel"
        value={state.riskLevel}
        onChange={(v) => onChange({ riskLevel: v })}
        options={options.riskLevels.map((o) => ({ value: o.value, label: RISK_LABEL[o.value] || o.value }))}
      />}

      <ChoiceRow
        title="Fund type"
        name="fundType"
        value={state.fundType}
        onChange={(v) => onChange({ fundType: v })}
        options={options.fundTypes.map((o) => ({ value: o.value, label: FUND_TYPE_LABEL[o.value] || o.value }))}
      />

      <CheckList title="Asset manager" name="amc" options={options.amcs} selected={state.amc} onChange={(v) => onChange({ amc: v })} />

      <Section title="1-year return (%)">
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="From" value={state.minReturn1Y} placeholder="e.g. 0" onCommit={(v) => onChange({ minReturn1Y: v })} />
          <NumberField label="To" value={state.maxReturn1Y} placeholder="e.g. 15" onCommit={(v) => onChange({ maxReturn1Y: v })} />
        </div>
      </Section>

      {options.ranges?.maxExpenseRatio != null && <Section title="Expense ratio">
        <NumberField label="At most (%)" value={state.maxExpenseRatio} placeholder="e.g. 2" onCommit={(v) => onChange({ maxExpenseRatio: v })} />
        <p className="mt-1.5 text-xs text-muted">Funds that don&rsquo;t disclose an expense ratio are left out when this is set.</p>
      </Section>}
      <p className="border-t border-line pt-4 text-xs leading-relaxed text-muted">
        Risk level and expense ratio filters appear once funds have that data. The cited sources don&rsquo;t publish them.
      </p>
    </div>
  );
}
