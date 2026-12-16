/**
 * Pure analytics functions for NAV series. No database access, so they are easy to unit test.
 *
 * Input series items look like { navDate: 'YYYY-MM-DD', navValue: '12.3456' }.
 * All results are PRICE returns: they ignore dividends and other distributions.
 * Percentages are returned as numbers with 4 decimal places (e.g. 13.9123 means 13.9123%).
 */

// Periods per year used to annualize volatility.
// DAILY uses 250 (approximate trading days; DSE trades Sunday-Thursday). Change it here if
// your team agrees on another convention.
const PERIODS_PER_YEAR = Object.freeze({ DAILY: 250, WEEKLY: 52, MONTHLY: 12 });

const RETURN_PERIODS = Object.freeze([
  { key: '1M', months: 1 },
  { key: '3M', months: 3 },
  { key: '6M', months: 6 },
  { key: '1Y', months: 12 },
  { key: '3Y', months: 36 },
  { key: '5Y', months: 60 },
]);

const MIN_VOLATILITY_OBSERVATIONS = 12;

// Real NAV data can have gaps. A period return is only shown when a NAV exists close to the
// period's start date, so a "6 months" figure can never quietly be measured over 13 months.
const maxStartGapDays = (months) => (months <= 3 ? 10 : 31);
const MS_PER_DAY = 86400000;

const REASONS = Object.freeze({
  NO_NAV_DATA: 'NO_NAV_DATA',
  INSUFFICIENT_HISTORY: 'INSUFFICIENT_HISTORY',
  INSUFFICIENT_OBSERVATIONS: 'INSUFFICIENT_OBSERVATIONS',
  NO_OVERLAPPING_PERIOD: 'NO_OVERLAPPING_PERIOD',
});

// ---------- date helpers (UTC, string based, no timezone surprises) ----------

function parseDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function formatDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function daysBetween(fromDate, toDate) {
  return Math.round((parseDate(toDate) - parseDate(fromDate)) / MS_PER_DAY);
}

/** Adds (or subtracts) months, clamping the day: 2026-03-31 minus 1 month -> 2026-02-28. */
function addMonths(dateStr, months) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ty = Math.floor(total / 12);
  const tm = total - ty * 12;
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return formatDate(Date.UTC(ty, tm, Math.min(d, lastDay)));
}

function round(x, dp = 4) {
  if (x === null || x === undefined || !Number.isFinite(x)) return null;
  const f = 10 ** dp;
  return Math.round((x + Number.EPSILON * Math.sign(x)) * f) / f;
}

const toPct = (ratio) => round(ratio * 100, 4);

// ---------- series helpers ----------

/** Converts DB rows to [{ date, value }] sorted by date, dropping invalid rows. */
function normalize(series) {
  return (series || [])
    .map((row) => ({ date: String(row.navDate ?? row.date), value: Number(row.navValue ?? row.value) }))
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(p.value) && p.value > 0)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Index of the last point on or before dateStr, or -1. Points must be sorted. */
function findOnOrBefore(points, dateStr) {
  let lo = 0;
  let hi = points.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].date <= dateStr) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

function sliceByDate(points, from, to) {
  return points.filter((p) => (!from || p.date >= from) && (!to || p.date <= to));
}

/** Works out how often NAV is published from the median gap between dates. */
function detectFrequency(points) {
  if (points.length < 2) return { frequency: null, periodsPerYear: null };
  const gaps = [];
  for (let i = 1; i < points.length; i += 1) gaps.push(daysBetween(points[i - 1].date, points[i].date));
  gaps.sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  const median = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
  if (median <= 4) return { frequency: 'DAILY', periodsPerYear: PERIODS_PER_YEAR.DAILY };
  if (median <= 10) return { frequency: 'WEEKLY', periodsPerYear: PERIODS_PER_YEAR.WEEKLY };
  if (median <= 45) return { frequency: 'MONTHLY', periodsPerYear: PERIODS_PER_YEAR.MONTHLY };
  // Irregular data: use the number of observations actually seen per year.
  const span = daysBetween(points[0].date, points[points.length - 1].date);
  return { frequency: 'IRREGULAR', periodsPerYear: ((points.length - 1) * 365.25) / span };
}

// ---------- metrics ----------

/** (1 + r)^(365 / days) - 1. Only meaningful for periods of at least one year. */
function annualize(totalReturn, days) {
  if (!Number.isFinite(totalReturn) || days <= 0) return null;
  return (1 + totalReturn) ** (365 / days) - 1;
}

function emptyPeriod(key, reason) {
  return {
    key,
    startDate: null,
    endDate: null,
    startNav: null,
    endNav: null,
    returnPct: null,
    annualizedReturnPct: null,
    reason,
  };
}

/** Return between two points, annualized when the span is at least one year. */
function returnBetween(key, start, end, { annualizeIfYearOrMore = true } = {}) {
  const ratio = end.value / start.value - 1;
  const days = daysBetween(start.date, end.date);
  return {
    key,
    startDate: start.date,
    endDate: end.date,
    startNav: round(start.value, 4),
    endNav: round(end.value, 4),
    returnPct: toPct(ratio),
    annualizedReturnPct: annualizeIfYearOrMore && days >= 365 ? toPct(annualize(ratio, days)) : null,
    reason: null,
  };
}

/**
 * Return over the last `months` months, ending at the latest NAV.
 * Starts from the last NAV on or before the period's start date.
 */
function periodReturn(points, months, key = `${months}M`) {
  if (points.length < 2) return emptyPeriod(key, points.length ? REASONS.INSUFFICIENT_HISTORY : REASONS.NO_NAV_DATA);
  const end = points[points.length - 1];
  const target = addMonths(end.date, -months);
  const idx = findOnOrBefore(points, target);
  if (idx === -1 || daysBetween(points[idx].date, target) > maxStartGapDays(months)) {
    return emptyPeriod(key, REASONS.INSUFFICIENT_HISTORY);
  }
  const result = returnBetween(key, points[idx], end);
  // A 1-year (or shorter) return is already a yearly figure: only longer periods are annualized.
  if (months <= 12) result.annualizedReturnPct = null;
  return result;
}

/** Return since the first available NAV. */
function sinceFirstNav(points) {
  if (points.length < 2) return emptyPeriod('SI', points.length ? REASONS.INSUFFICIENT_HISTORY : REASONS.NO_NAV_DATA);
  return returnBetween('SI', points[0], points[points.length - 1]);
}

/** Annualized standard deviation of periodic log returns, in percent. */
function volatility(points, periodsPerYear) {
  if (points.length < MIN_VOLATILITY_OBSERVATIONS) {
    return { volatilityPct: null, observations: points.length, reason: REASONS.INSUFFICIENT_OBSERVATIONS };
  }
  const logReturns = [];
  for (let i = 1; i < points.length; i += 1) logReturns.push(Math.log(points[i].value / points[i - 1].value));
  const mean = logReturns.reduce((s, r) => s + r, 0) / logReturns.length;
  const variance = logReturns.reduce((s, r) => s + (r - mean) ** 2, 0) / (logReturns.length - 1);
  const ppy = periodsPerYear || detectFrequency(points).periodsPerYear;
  return {
    volatilityPct: toPct(Math.sqrt(variance) * Math.sqrt(ppy)),
    observations: points.length,
    reason: null,
  };
}

/** Largest peak-to-trough fall, in percent (0 or negative). */
function maxDrawdown(points) {
  if (points.length < 2) {
    return { maxDrawdownPct: null, peakDate: null, troughDate: null, reason: REASONS.INSUFFICIENT_HISTORY };
  }
  let peak = points[0];
  let worst = 0;
  let worstPeakDate = null;
  let troughDate = null;
  for (const p of points) {
    if (p.value > peak.value) peak = p;
    const dd = p.value / peak.value - 1;
    if (dd < worst) {
      worst = dd;
      worstPeakDate = peak.date;
      troughDate = p.date;
    }
  }
  return { maxDrawdownPct: toPct(worst), peakDate: worstPeakDate, troughDate, reason: null };
}

/** Date range shared by every series, or null when they don't overlap. */
function overlapRange(pointLists) {
  if (!pointLists.length || pointLists.some((pts) => pts.length === 0)) return null;
  const from = pointLists.map((pts) => pts[0].date).sort().pop();
  const to = pointLists.map((pts) => pts[pts.length - 1].date).sort()[0];
  if (from > to) return null;
  return { from, to, days: daysBetween(from, to) };
}

/** Rescales a series so its first value is `base` (default 100). */
function rebase(points, base = 100) {
  if (!points.length) return [];
  const first = points[0].value;
  return points.map((p) => ({ date: p.date, value: round((p.value / first) * base, 4) }));
}

/** Everything the fund detail page needs, computed from the full NAV history. */
function computePerformance(series) {
  const points = normalize(series);
  if (!points.length) {
    return {
      asOf: null,
      firstNavDate: null,
      frequency: null,
      observations: 0,
      periods: [...RETURN_PERIODS.map((p) => emptyPeriod(p.key, REASONS.NO_NAV_DATA)), emptyPeriod('SI', REASONS.NO_NAV_DATA)],
      volatility1Y: { volatilityPct: null, observations: 0, reason: REASONS.NO_NAV_DATA, from: null, to: null },
      maxDrawdown: { maxDrawdownPct: null, peakDate: null, troughDate: null, reason: REASONS.NO_NAV_DATA, from: null, to: null },
    };
  }
  const end = points[points.length - 1];
  const { frequency, periodsPerYear } = detectFrequency(points);

  const periods = RETURN_PERIODS.map((p) => periodReturn(points, p.months, p.key));
  periods.push(sinceFirstNav(points));

  // Volatility over the last 12 months, only if the history covers the whole year.
  const yearStart = addMonths(end.date, -12);
  let volatility1Y;
  const yearStartIdx = findOnOrBefore(points, yearStart);
  if (yearStartIdx === -1 || daysBetween(points[yearStartIdx].date, yearStart) > maxStartGapDays(12)) {
    volatility1Y = { volatilityPct: null, observations: 0, reason: REASONS.INSUFFICIENT_HISTORY, from: null, to: null };
  } else {
    const window = sliceByDate(points, points[findOnOrBefore(points, yearStart)].date, end.date);
    volatility1Y = { ...volatility(window, periodsPerYear), from: window[0].date, to: end.date };
  }

  const dd = maxDrawdown(points);
  return {
    asOf: end.date,
    firstNavDate: points[0].date,
    frequency,
    observations: points.length,
    periods,
    volatility1Y,
    maxDrawdown: { ...dd, from: points[0].date, to: end.date },
  };
}

/** Metrics for one fund over an already-sliced comparison window. */
function computeWindowMetrics(points, periodsPerYear) {
  if (points.length < 2) {
    return {
      totalReturnPct: null,
      annualizedReturnPct: null,
      volatilityPct: null,
      maxDrawdownPct: null,
      periods: RETURN_PERIODS.filter((p) => p.months <= 36).map((p) => emptyPeriod(p.key, REASONS.INSUFFICIENT_HISTORY)),
      reasons: { totalReturn: REASONS.INSUFFICIENT_HISTORY },
    };
  }
  const total = returnBetween('WINDOW', points[0], points[points.length - 1]);
  const vol = volatility(points, periodsPerYear);
  const dd = maxDrawdown(points);
  return {
    totalReturnPct: total.returnPct,
    annualizedReturnPct: total.annualizedReturnPct,
    volatilityPct: vol.volatilityPct,
    maxDrawdownPct: dd.maxDrawdownPct,
    periods: RETURN_PERIODS.filter((p) => p.months <= 36).map((p) => periodReturn(points, p.months, p.key)),
    reasons: {
      annualizedReturn: total.annualizedReturnPct === null ? REASONS.INSUFFICIENT_HISTORY : null,
      volatility: vol.reason,
      maxDrawdown: dd.reason,
    },
  };
}

/** Merges several rebased series into chart rows: [{ navDate, '1': 100, '2': 100 }]. */
function mergeForChart(seriesById) {
  const rows = new Map();
  for (const { id, points } of seriesById) {
    for (const p of points) {
      if (!rows.has(p.date)) rows.set(p.date, { navDate: p.date });
      rows.get(p.date)[String(id)] = p.value;
    }
  }
  return [...rows.values()].sort((a, b) => (a.navDate < b.navDate ? -1 : 1));
}

module.exports = {
  PERIODS_PER_YEAR,
  RETURN_PERIODS,
  MIN_VOLATILITY_OBSERVATIONS,
  REASONS,
  addMonths,
  daysBetween,
  round,
  normalize,
  findOnOrBefore,
  sliceByDate,
  detectFrequency,
  annualize,
  periodReturn,
  sinceFirstNav,
  volatility,
  maxDrawdown,
  overlapRange,
  rebase,
  computePerformance,
  computeWindowMetrics,
  mergeForChart,
};
