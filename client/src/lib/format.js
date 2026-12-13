// Display helpers. The API sends DECIMAL values as strings; we convert only for display.

export const CURRENCY_LABEL = 'Tk'; // agree with the team: 'BDT', 'Tk' or '৳'

export const toNumber = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

/** NAVs are published to 2 decimal places in Bangladesh, so that is how they are shown. */
export function formatNav(v, dp = 2) {
  const n = toNumber(v);
  if (n === null || Number.isNaN(n)) return null;
  return n.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

/** "+12.34%" / "−3.10%" (a real minus sign) / "0.00%". */
export function formatPct(v, { sign = true, dp = 2 } = {}) {
  const n = toNumber(v);
  if (n === null || Number.isNaN(n)) return null;
  const abs = Math.abs(n).toFixed(dp);
  if (!sign) return `${n < 0 ? '−' : ''}${abs}%`;
  const prefix = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${prefix}${abs}%`;
}

export function formatMoney(v) {
  const n = toNumber(v);
  if (n === null || Number.isNaN(n)) return null;
  return `${CURRENCY_LABEL} ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

/** Fund sizes are easier to read in crore (1 crore = 10,000,000). */
export function formatCrore(v) {
  const n = toNumber(v);
  if (n === null || Number.isNaN(n)) return null;
  return `${CURRENCY_LABEL} ${(n / 1e7).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} crore`;
}

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortFmt = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const dayMonthFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function toUtcDate(s) {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** '2026-12-10' -> '10 Dec 2026' (no timezone shift: the date is treated as a calendar date). */
export const formatDate = (s) => (s ? dateFmt.format(toUtcDate(s)) : null);
export const formatMonthYear = (s) => (s ? shortFmt.format(toUtcDate(s)) : '');
export const formatDayMonth = (s) => (s ? dayMonthFmt.format(toUtcDate(s)) : '');

/** One tick at the first point of each month, thinned to at most maxTicks (avoids repeated month labels). */
export function monthStartTicks(dates, maxTicks = 8) {
  const ticks = [];
  let lastMonth = '';
  for (const d of dates) {
    const month = String(d).slice(0, 7);
    if (month !== lastMonth) {
      ticks.push(d);
      lastMonth = month;
    }
  }
  if (ticks.length <= maxTicks) return ticks;
  const step = Math.ceil(ticks.length / maxTicks);
  return ticks.filter((_, i) => i % step === 0);
}

export const FUND_TYPE_LABEL = { OPEN_END: 'Open-end', CLOSED_END: 'Closed-end' };
export const RISK_LABEL = { LOW: 'Low', MODERATE: 'Moderate', HIGH: 'High' };
export const DOC_TYPE_LABEL = {
  FACT_SHEET: 'Fact sheet',
  PROSPECTUS: 'Prospectus',
  ANNUAL_REPORT: 'Annual report',
  QUARTERLY_REPORT: 'Quarterly report',
  OTHER: 'Document',
};

export function formatFileSize(bytes) {
  const n = toNumber(bytes);
  if (!n) return '';
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}
