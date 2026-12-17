/**
 * The investor's portfolio. Fund holdings and crowdfunding participation are kept in SEPARATE
 * sections and never added together: one is simulated units valued at NAV, the other is simulated
 * contributions to projects. Nothing here is cash or real value.
 */
const { pool } = require('../../config/db');
const { todayInAppTimezone } = require('../../utils/http');
const { toIso } = require('../../shared/time');
const dec = require('../../shared/decimal');
const repo = require('./portfolio.repository');

const pct = (part, whole) => (Number(whole) === 0 ? null : Math.round((Number(part) / Number(whole)) * 10000) / 100);

async function fundSection(userId) {
  const rows = await repo.listHoldings(pool, userId);
  let cost = '0.00';
  let value = '0.00';
  let valuedCost = '0.00';
  const holdings = rows.map((h) => {
    const v = h.latestNav ? dec.valueOf(h.units, h.latestNav) : null;
    cost = dec.add(cost, h.costBdt, dec.MONEY);
    if (v !== null) {
      value = dec.add(value, v, dec.MONEY);
      valuedCost = dec.add(valuedCost, h.costBdt, dec.MONEY);
    }
    const gain = v === null ? null : dec.sub(v, h.costBdt, dec.MONEY);
    return {
      fundId: h.fundId,
      fundName: h.fundName,
      tradingCode: h.tradingCode,
      category: h.category,
      fundType: h.fundType,
      amcName: h.amcName,
      units: h.units,
      costBdt: h.costBdt,
      averageCostPerUnit: dec.format(dec.div(dec.parse(h.costBdt, 2), 2, dec.parse(h.units, 6), 6, 4), 4),
      latestNav: h.latestNav,
      latestNavDate: h.latestNavDate,
      valueBdt: v,
      gainBdt: gain,
      gainPct: gain === null ? null : pct(gain, h.costBdt),
      dataProvenance: h.dataProvenance,
    };
  });
  for (const h of holdings) h.weightPct = h.valueBdt === null ? null : pct(h.valueBdt, value);

  const byCategory = new Map();
  for (const h of holdings) {
    if (h.valueBdt === null) continue;
    byCategory.set(h.category || 'Other', dec.add(byCategory.get(h.category || 'Other') || '0.00', h.valueBdt, dec.MONEY));
  }
  const gain = dec.sub(value, valuedCost, dec.MONEY);
  return {
    holdings,
    totals: {
      costBdt: cost,
      valueBdt: value,
      gainBdt: gain,
      gainPct: pct(gain, valuedCost),
      realizedGainBdt: dec.format(dec.parse(await repo.realizedGain(pool, userId), 2), 2),
      funds: holdings.length,
    },
    allocationByCategory: [...byCategory.entries()].map(([category, v]) => ({ category, valueBdt: v, pct: pct(v, value) })).sort((a, b) => b.pct - a.pct),
  };
}

async function crowdfundingSection(userId) {
  const rows = await repo.listParticipation(pool, userId);
  let total = '0.00';
  const byStatus = {};
  const items = rows.map((r) => {
    const contributed = dec.format(dec.parse(r.contributedBdt, 2), 2);
    total = dec.add(total, contributed, dec.MONEY);
    if (Number(r.contributions) > 0) byStatus[r.status] = dec.add(byStatus[r.status] || '0.00', contributed, dec.MONEY);
    return {
      campaignId: r.campaignId,
      title: r.title,
      status: r.status,
      categoryName: r.categoryName,
      endDate: r.endDate,
      contributedBdt: contributed,
      reversedBdt: dec.format(dec.parse(r.reversedBdt, 2), 2),
      contributions: Number(r.contributions),
      progressPct: r.targetAmountBdt ? pct(r.raisedBdt, r.targetAmountBdt) : null,
      firstAt: toIso(r.firstAt),
      lastAt: toIso(r.lastAt),
    };
  });
  return {
    items,
    totals: { contributedBdt: total, campaigns: items.filter((i) => i.contributions > 0).length },
    byStatus: Object.entries(byStatus).map(([status, amountBdt]) => ({ status, amountBdt, pct: pct(amountBdt, total) })),
  };
}

async function summary(user) {
  const [funds, crowdfunding, pending] = await Promise.all([fundSection(user.id), crowdfundingSection(user.id), repo.countPending(pool, user.id)]);
  return {
    asOf: todayInAppTimezone(),
    funds,
    crowdfunding,
    pending: { investmentRequests: pending.investment, withdrawalRequests: pending.withdrawal, pendingInvestmentBdt: dec.format(dec.parse(pending.pendingInvestmentBdt, 2), 2) },
  };
}

const toEvent = (e) => ({
  id: Number(e.id),
  kind: e.kind,
  fundId: e.fundId,
  fundName: e.fundName,
  tradingCode: e.tradingCode,
  units: e.units,
  amountBdt: e.amountBdt,
  navValue: e.navValue,
  navDate: e.navDate,
  effectiveDate: e.effectiveDate,
  costChangeBdt: e.costChangeBdt,
  realizedGainBdt: e.realizedGainBdt,
  unitsAfter: e.unitsAfter,
  costAfterBdt: e.costAfterBdt,
  requestId: e.investmentRequestId || e.withdrawalRequestId,
  dataProvenance: e.dataProvenance,
  recordedAt: toIso(e.createdAt),
});

/**
 * Simulated value over time, rebuilt from the ledger and the published NAVs (no stored snapshots):
 * at each NAV date, units held that day × the latest NAV on or before that day, and the cost still invested.
 * Units and cost are summed from the events in request-date order.
 */
function valueSeries(events, navRows, today) {
  if (!events.length) return [];
  const navs = new Map();
  for (const n of navRows) {
    if (!navs.has(n.fundId)) navs.set(n.fundId, []);
    navs.get(n.fundId).push(n);
  }
  const start = events[0].effectiveDate;
  const dates = new Set([...events.map((e) => e.effectiveDate), ...navRows.map((n) => n.navDate).filter((d) => d >= start && d <= today), today]);
  const points = [];
  for (const date of [...dates].sort()) {
    const units = new Map();
    let cost = '0.00';
    for (const e of events) {
      if (e.effectiveDate > date) break;
      // Sum signed units rather than using unitsAfter: approvals can happen in a different order from request dates.
      const signed = e.kind === 'INVESTMENT' ? e.units : dec.sub('0', e.units, dec.UNITS);
      units.set(e.fundId, dec.add(units.get(e.fundId) || '0', signed, dec.UNITS));
      cost = dec.add(cost, e.costChangeBdt, dec.MONEY);
    }
    let value = '0.00';
    let complete = true;
    for (const [fundId, u] of units) {
      if (dec.cmp(u, '0', dec.UNITS) === 0) continue;
      const series = navs.get(fundId) || [];
      let nav = null;
      for (const n of series) {
        if (n.navDate > date) break;
        nav = n;
      }
      if (!nav) {
        complete = false;
        continue;
      }
      value = dec.add(value, dec.valueOf(u, nav.navValue), dec.MONEY);
    }
    points.push({ date, valueBdt: value, costBdt: cost, complete });
  }
  return points;
}

async function history(user) {
  const events = await repo.listEvents(pool, user.id);
  const today = todayInAppTimezone();
  let series = [];
  if (events.length) {
    const fundIds = [...new Set(events.map((e) => e.fundId))];
    // NAVs from a little before the first event, so the first point has a price.
    const navRows = await repo.navSeries(pool, fundIds, '1900-01-01');
    series = valueSeries(events, navRows, today);
  }
  return { events: events.map(toEvent).reverse(), valueSeries: series };
}

module.exports = { summary, history, valueSeries, fundSection, crowdfundingSection };
