import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { EASE } from './Motion';

/* Small shared building blocks for forms and admin screens. */

export function Spinner({ className = '' }) {
  return <span aria-hidden="true" className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} />;
}

/** A submit button that shows a spinner and stays disabled while the request runs. */
export function SubmitButton({ busy, children, className = 'btn btn-brass w-full', busyText }) {
  return (
    <button type="submit" className={className} disabled={busy} aria-busy={busy}>
      {busy && <Spinner />}
      {busy && busyText ? busyText : children}
    </button>
  );
}

/** Label, input, hint and error message wired together for screen readers. */
export function Field({ label, error, hint, children, optional = false }) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id} className="flex items-baseline justify-between text-sm font-semibold text-ink">
        {label}
        {optional && <span className="text-xs font-normal text-muted">Optional</span>}
      </label>
      <div className="mt-1.5">{children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}</div>
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      )}
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            id={`${id}-error`}
            className="mt-1 text-sm text-loss"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

export function TextArea({ label, error, hint, optional, ...input }) {
  return (
    <Field label={label} error={error} hint={hint} optional={optional}>
      {(a11y) => <textarea className={`field min-h-24 ${error ? 'border-loss' : ''}`} {...a11y} {...input} />}
    </Field>
  );
}

export function SelectInput({ label, error, hint, optional, options, ...input }) {
  return (
    <Field label={label} error={error} hint={hint} optional={optional}>
      {(a11y) => (
        <select className={`field ${error ? 'border-loss' : ''}`} {...a11y} {...input}>
          {options.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function TextInput({ label, error, hint, optional, ...input }) {
  return (
    <Field label={label} error={error} hint={hint} optional={optional}>
      {(a11y) => <input className={`field ${error ? 'border-loss' : ''}`} {...a11y} {...input} />}
    </Field>
  );
}

export function PasswordInput({ label = 'Password', error, hint, ...input }) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label} error={error} hint={hint}>
      {(a11y) => (
        <div className="relative">
          <input className={`field pr-20 ${error ? 'border-loss' : ''}`} type={show ? 'text' : 'password'} {...a11y} {...input} />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-semibold text-note hover:bg-paper-2"
            aria-pressed={show}
          >
            {show ? 'Hide' : 'Show'}
          </button>
        </div>
      )}
    </Field>
  );
}

/** Live checklist for a new password; mirrors the server's rules. */
export function PasswordRules({ value }) {
  const rules = [
    ['At least 8 characters', value.length >= 8],
    ['A letter and a number', /[A-Za-z]/.test(value) && /\d/.test(value)],
  ];
  return (
    <ul className="mt-2 space-y-1 text-xs" aria-label="Password rules">
      {rules.map(([text, ok]) => (
        <li key={text} className={`flex items-center gap-1.5 transition-colors ${ok ? 'text-gain' : 'text-muted'}`}>
          <span aria-hidden="true" className={`grid h-4 w-4 place-items-center rounded-full border ${ok ? 'border-gain bg-gain text-paper' : 'border-line'}`}>
            {ok ? '✓' : ''}
          </span>
          {text}
          <span className="sr-only">{ok ? '(done)' : '(not yet)'}</span>
        </li>
      ))}
    </ul>
  );
}

export function Alert({ tone = 'error', children, className = '' }) {
  const styles = {
    error: 'border-loss/30 bg-[#fdeceb] text-[#7c1d16]',
    success: 'border-gain/30 bg-[#e8f5ec] text-[#0d5c2d]',
    info: 'border-brass/40 bg-[#fbf3de] text-[#5c420b]',
  };
  return (
    <motion.div
      role={tone === 'error' ? 'alert' : 'status'}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-lg border px-4 py-3 text-sm ${styles[tone]} ${className}`}
    >
      {children}
    </motion.div>
  );
}

// Every status label and colour in the app comes from this one table.
const STATUS = {
  ACTIVE: ['Active', 'bg-[#e8f5ec] text-[#0d5c2d]'],
  DISABLED: ['Disabled', 'bg-paper-2 text-muted'],
  LOCKED: ['Locked', 'bg-[#fdeceb] text-[#7c1d16]'],
  SUCCESS: ['Success', 'bg-[#e8f5ec] text-[#0d5c2d]'],
  DENIED: ['Denied', 'bg-[#fdeceb] text-[#7c1d16]'],
  FAILURE: ['Failed', 'bg-[#fff3d6] text-brass-ink'],
  DRAFT: ['Draft', 'bg-paper-2 text-muted'],
  PENDING: ['Waiting for review', 'bg-[#fff3d6] text-brass-ink'],
  PENDING_REVIEW: ['Waiting for review', 'bg-[#fff3d6] text-brass-ink'],
  APPROVED: ['Approved', 'bg-[#e8f5ec] text-[#0d5c2d]'],
  REJECTED: ['Rejected', 'bg-[#fdeceb] text-[#7c1d16]'],
  IN_REVIEW: ['Waiting for review', 'bg-[#fff3d6] text-brass-ink'],
  RETURNED: ['Sent back', 'bg-[#fdeceb] text-[#7c1d16]'],
  PUBLISHED: ['Published', 'bg-[#e8f5ec] text-[#0d5c2d]'],
  ARCHIVED: ['Archived', 'bg-paper-2 text-muted'],
  // crowdfunding campaigns
  SUBMITTED: ['Submitted', 'bg-[#fff3d6] text-brass-ink'],
  UNDER_REVIEW: ['Under review', 'bg-[#fff3d6] text-brass-ink'],
  CHANGES_REQUESTED: ['Changes requested', 'bg-[#fdeceb] text-[#7c1d16]'],
  OPEN: ['Open', 'bg-note text-paper'],
  FUNDED: ['Funded', 'bg-[#e8f5ec] text-[#0d5c2d]'],
  UNSUCCESSFUL: ['Target not reached', 'bg-paper-2 text-muted'],
  COMPLETED: ['Completed', 'bg-deep text-brass-2'],
  SUSPENDED: ['Paused by FundBridge', 'bg-[#fdeceb] text-[#7c1d16]'],
  CANCELLED: ['Cancelled', 'bg-paper-2 text-muted'],
  VALID: ['Recorded', 'bg-[#e8f5ec] text-[#0d5c2d]'],
  // complaints and consultations
  IN_PROGRESS: ['In progress', 'bg-[#fff3d6] text-brass-ink'],
  RESOLVED: ['Resolved', 'bg-[#e8f5ec] text-[#0d5c2d]'],
  WITHDRAWN: ['Withdrawn', 'bg-paper-2 text-muted'],
  REQUESTED: ['Waiting for the expert', 'bg-[#fff3d6] text-brass-ink'],
  CONFIRMED: ['Confirmed', 'bg-note text-paper'],
  DECLINED: ['Declined', 'bg-[#fdeceb] text-[#7c1d16]'],
  EXPIRED: ['Expired', 'bg-paper-2 text-muted'],
  REVERSED: ['Reversed', 'bg-paper-2 text-muted'],
  // assistant document index
  INDEXED: ['Searchable', 'bg-[#e8f5ec] text-[#0d5c2d]'],
  FAILED: ['Could not be read', 'bg-[#fdeceb] text-[#7c1d16]'],
};

export function StatusBadge({ status, label }) {
  const [text, cls] = STATUS[status] || [status, 'bg-paper-2 text-muted'];
  return <span className={`chip ${cls}`}>{label || text}</span>;
}

export const ROLE_LABEL = {
  INVESTOR: 'Investor',
  ADMIN: 'Administrator',
  FUND_MANAGER: 'Fund manager',
  ORGANIZER: 'Project organizer',
  EXPERT: 'Financial expert',
};

export function RoleChips({ roles }) {
  return (
    <span className="flex flex-wrap gap-1">
      {roles.map((r) => (
        <span key={r} className={`chip ${r === 'ADMIN' ? 'chip-code' : 'chip-soft'}`}>
          {ROLE_LABEL[r] || r}
        </span>
      ))}
    </span>
  );
}

/** Modal dialog: focus moves in, Esc and the backdrop close it, focus returns afterwards. */
export function Dialog({ open, onClose, title, children, width = 'max-w-lg' }) {
  const panel = useRef(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    setTimeout(() => panel.current?.querySelector('input, select, button, textarea')?.focus(), 50);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80] grid place-items-center p-4">
          <motion.button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-deep/55"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className={`cert relative max-h-[90vh] w-full overflow-y-auto p-6 ${width}`}
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.3, ease: EASE }}
          >
            <div className="flex items-start gap-3">
              <h2 id={titleId} className="mr-auto text-2xl">
                {title}
              </h2>
              <button type="button" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg text-xl text-muted hover:bg-paper-2" aria-label="Close dialog">
                ×
              </button>
            </div>
            <div className="mt-4">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Formats an ISO time in Bangladesh time, e.g. "14 Dec 2026, 6:05 pm". */
const dhaka = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Dhaka',
});
export const formatDateTime = (iso) => (iso ? dhaka.format(new Date(iso)) : '');

/** Placeholder table rows while a list loads. */
export function SkeletonRows({ cols, rows = 6 }) {
  return Array.from({ length: rows }, (_, i) => (
    <tr key={i} className="border-b border-line/60" aria-hidden="true">
      {Array.from({ length: cols }, (__, j) => (
        <td key={j} className="px-4 py-4">
          <div className="skeleton h-4 w-full max-w-[10rem]" />
        </td>
      ))}
    </tr>
  ));
}
