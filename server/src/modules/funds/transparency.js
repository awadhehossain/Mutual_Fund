/**
 * Transparency indicator, 0 to 100. NOT an official rating: it only measures how much a fund
 * discloses and how recent its NAV is. The same formula is published on the Methodology page.
 *
 *   Disclosure (60 points): 6 points for each of 10 items the fund discloses.
 *   Freshness  (40 points): days since the latest NAV.  <= 7: 40,  <= 14: 30,  <= 31: 20,  <= 90: 10,  older: 0.
 */
const METHODOLOGY_VERSION = 1;
const POINTS_PER_ITEM = 6;

const ITEMS = [
  ['objective', 'Investment objective', (f) => Boolean(f.hasObjective)],
  ['inceptionDate', 'Launch date', (f) => Boolean(f.inceptionDate)],
  ['expenseRatio', 'Expense ratio', (f) => f.expenseRatioPct !== null && f.expenseRatioPct !== undefined],
  ['riskLevel', 'Risk rating', (f) => Boolean(f.riskLevel)],
  ['benchmark', 'Benchmark', (f) => Boolean(f.hasBenchmark)],
  ['minInvestment', 'Minimum investment', (f) => f.minInvestmentBdt !== null && f.minInvestmentBdt !== undefined],
  ['netAssets', 'Net assets', (f) => f.aumBdt !== null && f.aumBdt !== undefined],
  ['navAtCost', 'NAV at cost', (f) => f.latestNavAtCost !== null && f.latestNavAtCost !== undefined],
  ['documents', 'At least one fund document', (f) => Number(f.documentCount) > 0],
  ['dividends', 'Dividend history', (f) => Number(f.dividendCount) > 0],
];

const FRESHNESS_STEPS = [
  [7, 40],
  [14, 30],
  [31, 20],
  [90, 10],
];

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

function freshnessPoints(days) {
  if (days === null) return 0;
  for (const [maxDays, points] of FRESHNESS_STEPS) if (days <= maxDays) return points;
  return 0;
}

/** f: a fund row with the hasX and count columns from the repository; today: 'YYYY-MM-DD' in Bangladesh time. */
function transparency(f, today) {
  const items = ITEMS.map(([key, label, test]) => ({ key, label, disclosed: test(f) }));
  const disclosurePoints = items.filter((i) => i.disclosed).length * POINTS_PER_ITEM;
  const daysSinceNav = f.latestNavDate ? Math.max(0, daysBetween(f.latestNavDate, today)) : null;
  const fresh = freshnessPoints(daysSinceNav);
  return {
    score: disclosurePoints + fresh,
    label: 'Not an official rating',
    methodologyVersion: METHODOLOGY_VERSION,
    disclosure: { points: disclosurePoints, max: ITEMS.length * POINTS_PER_ITEM, items },
    freshness: { points: fresh, max: 40, daysSinceNav, latestNavDate: f.latestNavDate || null },
  };
}

module.exports = { transparency, ITEMS, FRESHNESS_STEPS, POINTS_PER_ITEM, METHODOLOGY_VERSION };
