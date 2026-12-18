// Unit tests for the exact decimal maths (units, value, cost), the value history,
// and the fund analytics (return, volatility, drawdown) and transparency score.
// Expected values are worked out by hand in the comments. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const dec = require('../src/shared/decimal');
const { valueSeries } = require('../src/modules/portfolio/portfolio.service');
const a = require('../src/modules/funds/analytics');
const { transparency } = require('../src/modules/funds/transparency');

// ---------- units = amount / NAV, scale 6, HALF_EVEN ----------

test('units for an ordinary amount', () => {
  // 10000 / 12.3456 = 810.00518403... -> 810.005184
  assert.equal(dec.unitsFor('10000.00', '12.3456'), '810.005184');
  // 50000 / 10.26 = 4873.29434697... -> 4873.294347 (7th digit 9 rounds up)
  assert.equal(dec.unitsFor('50000.00', '10.2600'), '4873.294347');
  // 1 / 3 = 0.3333333... -> 0.333333
  assert.equal(dec.unitsFor('1.00', '3.0000'), '0.333333');
});

test('units: an exact half rounds to the even digit', () => {
  // 1 / 25.6 = 0.0390625 exactly: the 6th digit is 2 (even), so the half rounds down -> 0.039062
  assert.equal(dec.unitsFor('1.00', '25.6000'), '0.039062');
  // 3 / 25.6 = 0.1171875 exactly: the 6th digit is 7 (odd), so the half rounds up -> 0.117188
  assert.equal(dec.unitsFor('3.00', '25.6000'), '0.117188');
});

test('value = units x NAV, scale 2, HALF_EVEN', () => {
  // 0.125 exactly -> 0.12 (2 is even); 0.375 exactly -> 0.38 (7 is odd)
  assert.equal(dec.valueOf('0.125000', '1.0000'), '0.12');
  assert.equal(dec.valueOf('0.375000', '1.0000'), '0.38');
  // 1500 x 9.54 = 14310.00
  assert.equal(dec.valueOf('1500.000000', '9.5400'), '14310.00');
  // 810.005184 x 12.3456 = 9999.9999995... -> 10000.00
  assert.equal(dec.valueOf('810.005184', '12.3456'), '10000.00');
});

test('average cost removed on a withdrawal', () => {
  // a third of Tk 100: 33.333... -> 33.33
  assert.equal(dec.costRemoved('1.000000', '3.000000', '100.00'), '33.33');
  // everything withdrawn: the whole cost goes, nothing is left by rounding
  assert.equal(dec.costRemoved('3.000000', '3.000000', '100.00'), '100.00');
  // 1500 of 4873.294347 units bought for Tk 50000: 50000 x 1500 / 4873.294347 = 15390.0003... -> 15390.00
  assert.equal(dec.costRemoved('1500.000000', '4873.294347', '50000.00'), '15390.00');
});

test('parsing rejects anything that is not a plain decimal', () => {
  for (const bad of ['1e5', '12,5', 'abc', '', '1.2.3']) assert.throws(() => dec.parse(bad, 2), bad);
  assert.equal(dec.parse('1.234565', 5), 123456n); // extra digit is a half: 6 is even, stays
  assert.equal(dec.format(-1234n, 2), '-12.34');
});

// ---------- value history from the ledger ----------

test('value history sums units by request date, whatever order approvals came in', () => {
  const events = [
    // investment of 100 units on 01-10, approved after the withdrawal below
    { fundId: 1, kind: 'INVESTMENT', units: '100.000000', effectiveDate: '2026-01-10', costChangeBdt: '1000.00' },
    { fundId: 1, kind: 'WITHDRAWAL', units: '40.000000', effectiveDate: '2026-01-20', costChangeBdt: '-400.00' },
  ];
  const navs = [
    { fundId: 1, navDate: '2026-01-05', navValue: '10.0000' },
    { fundId: 1, navDate: '2026-01-15', navValue: '12.0000' },
  ];
  const s = valueSeries(events, navs, '2026-01-25');
  const at = Object.fromEntries(s.map((p) => [p.date, p]));
  assert.equal(at['2026-01-10'].valueBdt, '1000.00'); // 100 x 10
  assert.equal(at['2026-01-15'].valueBdt, '1200.00'); // 100 x 12
  assert.equal(at['2026-01-20'].valueBdt, '720.00'); // 60 x 12
  assert.equal(at['2026-01-25'].costBdt, '600.00');
  assert.equal(valueSeries([], navs, '2026-01-25').length, 0);
});

// ---------- fund analytics ----------

const series = (values, start = '2025-01-05', stepDays = 7) =>
  values.map((v, i) => {
    const d = new Date(`${start}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i * stepDays);
    return { date: d.toISOString().slice(0, 10), value: v };
  });

test('period return and annualized return', () => {
  // 10 -> 9.9 over exactly 365 days: 9.9 / 10 - 1 = -1%; a one-year span annualizes to the same -1%
  const pts = [
    { date: '2025-01-01', value: 10 },
    { date: '2025-07-01', value: 11 },
    { date: '2026-01-01', value: 9.9 },
  ];
  const r = a.sinceFirstNav(pts);
  assert.equal(r.returnPct, -1);
  assert.equal(r.annualizedReturnPct, -1);
  // 100 -> 121 over 730 days: total +21%, annualized (1.21)^(365/730) - 1 = 1.1 - 1 = +10%
  const two = a.sinceFirstNav([
    { date: '2024-01-01', value: 100 },
    { date: '2025-12-31', value: 121 },
  ]);
  assert.equal(two.returnPct, 21);
  assert.equal(two.annualizedReturnPct, 10);
  // shorter than a year: not annualized
  assert.equal(a.sinceFirstNav(series([10, 11])).annualizedReturnPct, null);
});

test('maximum drawdown', () => {
  // peak 11 then 9.9: 9.9 / 11 - 1 = -10%
  const r = a.maxDrawdown(series([10, 11, 10.5, 9.9, 10.8]));
  assert.equal(r.maxDrawdownPct, -10);
  assert.equal(r.peakDate, '2025-01-12');
  assert.equal(r.troughDate, '2025-01-26');
  // a series that only rises has no drawdown
  assert.equal(a.maxDrawdown(series([1, 2, 3])).maxDrawdownPct, 0);
});

test('volatility: weekly data, at least 12 observations', () => {
  // 12 weekly NAVs alternating 100, 110: 11 log returns, six of +ln(1.1) and five of -ln(1.1).
  // a = ln 1.1 = 0.0953102; mean = a/11; sum of squared deviations = 6(10a/11)^2 + 5(12a/11)^2 = 1320a^2/121.
  // Sample variance = that / 10 = 1.090909a^2; sd = 1.044466a = 0.0995482; x sqrt(52) = 0.717853 -> 71.7853%
  const pts = series([100, 110, 100, 110, 100, 110, 100, 110, 100, 110, 100, 110]);
  assert.equal(a.detectFrequency(pts).frequency, 'WEEKLY');
  assert.equal(a.volatility(pts).volatilityPct, 71.7853);
  // 11 observations: not shown, with a reason
  const short = a.volatility(pts.slice(0, 11));
  assert.equal(short.volatilityPct, null);
  assert.equal(short.reason, 'INSUFFICIENT_OBSERVATIONS');
});

// ---------- transparency score ----------

test('transparency score = 6 x disclosed items + freshness', () => {
  const fund = {
    hasObjective: 1,
    inceptionDate: '2010-01-01',
    expenseRatioPct: null,
    riskLevel: 'HIGH',
    hasBenchmark: 0,
    minInvestmentBdt: null,
    aumBdt: '1000000.00',
    latestNavAtCost: '10.0000',
    documentCount: 0,
    dividendCount: 3,
    latestNavDate: '2026-12-07',
  };
  // disclosed: objective, launch date, risk, net assets, NAV at cost, dividends = 6 items x 6 = 36
  // NAV 10 days old -> 30 points; total 66
  const t = transparency(fund, '2026-12-17');
  assert.equal(t.disclosure.points, 36);
  assert.equal(t.freshness.points, 30);
  assert.equal(t.score, 66);
  assert.equal(t.label, 'Not an official rating');
  // boundaries: 7 days -> 40, 8 days -> 30, 91 days -> 0, no NAV -> 0
  assert.equal(transparency({ ...fund, latestNavDate: '2026-12-10' }, '2026-12-17').freshness.points, 40);
  assert.equal(transparency({ ...fund, latestNavDate: '2026-12-09' }, '2026-12-17').freshness.points, 30);
  assert.equal(transparency({ ...fund, latestNavDate: '2026-09-17' }, '2026-12-17').freshness.points, 0);
  assert.equal(transparency({ ...fund, latestNavDate: null }, '2026-12-17').freshness.points, 0);
});
