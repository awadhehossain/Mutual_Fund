/**
 * Simulated investment and withdrawal requests.
 * PENDING_REVIEW -> APPROVED | REJECTED (administrator), PENDING_REVIEW -> CANCELLED (the investor).
 * Approval does everything in ONE transaction: NAV lookup, units, holding, ledger event, request, audit.
 * No money moves and no real units exist: every row is SIMULATED (or SAMPLE when seeded).
 */
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { todayInAppTimezone } = require('../../utils/http');
const { recordAudit } = require('../../shared/audit');
const { notify } = require('../../shared/notify');
const { toIso } = require('../../shared/time');
const { getSettings } = require('../../shared/settings');
const dec = require('../../shared/decimal');
const repo = require('./portfolio.repository');

const MAX_PENDING_PER_INVESTOR = 10;
const KIND_LABEL = { INVESTMENT: 'investment', WITHDRAWAL: 'withdrawal' };

async function requestLimits(db = pool) {
  const { values } = await getSettings(db, 'portfolio.');
  return { minRequestBdt: Number(values['portfolio.minRequestBdt']), maxRequestBdt: Number(values['portfolio.maxRequestBdt']) };
}

function toRequest(r, { admin = false } = {}) {
  const out = {
    id: r.id,
    kind: r.kind,
    fundId: r.fundId,
    fundName: r.fundName,
    tradingCode: r.tradingCode,
    category: r.category,
    fundType: r.fundType,
    amountBdt: r.amountBdt,
    units: r.units,
    currency: 'BDT',
    requestDate: r.requestDate,
    status: r.status,
    navValue: r.navValue,
    navDate: r.navDate,
    reviewNote: r.reviewNote,
    reviewedAt: toIso(r.reviewedAt),
    cancelledAt: toIso(r.cancelledAt),
    dataProvenance: r.dataProvenance,
    createdAt: toIso(r.createdAt),
  };
  if (admin) {
    out.investorName = r.investorName;
    out.investorEmail = r.investorEmail;
    out.reviewerName = r.reviewerName || null;
  }
  return out;
}

/** The investor's own request, or 404 (another investor's request looks the same as a missing one). */
async function getOwnRequest(kind, id, user, db = pool, opts = {}) {
  const r = await repo.findRequest(db, kind, id, opts);
  if (!r || r.userId !== user.id) throw new AppError(404, 'REQUEST_NOT_FOUND', `${KIND_LABEL[kind][0].toUpperCase()}${KIND_LABEL[kind].slice(1)} request ${id} was not found.`);
  return r;
}

/** Same key again: return the first request if it asked for the same thing; otherwise 409. */
function replayOrConflict(existing, same) {
  if (!same(existing)) throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'This request key was already used for a different request.');
  return { request: toRequest(existing), replayed: true };
}

async function assertFundOpenForRequests(db, fundId) {
  const fund = await repo.findFund(db, fundId);
  if (!fund || fund.status !== 'PUBLISHED') throw new AppError(404, 'FUND_NOT_FOUND', `Fund ${fundId} was not found.`);
  return fund;
}

async function assertPendingRoom(db, userId) {
  const p = await repo.countPending(db, userId);
  if (p.investment + p.withdrawal >= MAX_PENDING_PER_INVESTOR) {
    throw new AppError(409, 'TOO_MANY_PENDING_REQUESTS', `You already have ${MAX_PENDING_PER_INVESTOR} requests waiting for review. Wait for a decision or cancel one.`);
  }
}

async function audit(conn, actor, action, r, kind, before, after, extra = {}, ip = null) {
  await recordAudit(conn, {
    actor,
    action,
    targetType: kind === 'INVESTMENT' ? 'INVESTMENT_REQUEST' : 'WITHDRAWAL_REQUEST',
    targetId: r.id,
    ip,
    metadata: { fundId: r.fundId, fundName: r.fundName, investorId: r.userId, before, after, dataProvenance: r.dataProvenance, ...extra },
  });
}

// ---------- investor: submit, list, cancel ----------

async function simulateInvestment(user, { fundId, amountBdt }, key, ip) {
  const sameAsFirst = (r) => r.fundId === fundId && dec.cmp(r.amountBdt, amountBdt, dec.MONEY) === 0;
  const existing = await repo.findRequestByKey(pool, 'INVESTMENT', user.id, key);
  if (existing) return replayOrConflict(existing, sameAsFirst);

  const fund = await assertFundOpenForRequests(pool, fundId);
  if (!(await repo.latestNav(pool, fundId))) throw new AppError(422, 'FUND_HAS_NO_NAV', 'This fund has no published NAV yet, so a request cannot be valued.');
  const limits = await requestLimits();
  const min = Math.max(limits.minRequestBdt, fund.minInvestmentBdt ? Number(fund.minInvestmentBdt) : 0);
  const field = (message) => [{ field: 'amountBdt', message }];
  if (dec.cmp(amountBdt, String(min), dec.MONEY) < 0) {
    throw new AppError(422, 'AMOUNT_TOO_SMALL', `The smallest request for this fund is Tk ${min.toLocaleString('en-IN')}.`, field(`At least Tk ${min.toLocaleString('en-IN')}.`));
  }
  if (dec.cmp(amountBdt, String(limits.maxRequestBdt), dec.MONEY) > 0) {
    throw new AppError(422, 'AMOUNT_TOO_LARGE', `The largest request is Tk ${limits.maxRequestBdt.toLocaleString('en-IN')}.`, field(`At most Tk ${limits.maxRequestBdt.toLocaleString('en-IN')}.`));
  }
  await assertPendingRoom(pool, user.id);

  try {
    const id = await withTransaction(async (conn) => {
      const newId = await repo.insertInvestmentRequest(conn, { userId: user.id, fundId, amountBdt, requestDate: todayInAppTimezone(), idempotencyKey: key });
      const r = await repo.findRequest(conn, 'INVESTMENT', newId);
      await audit(conn, user, 'INVESTMENT_REQUEST_SUBMITTED', r, 'INVESTMENT', null, { status: 'PENDING_REVIEW', amountBdt }, {}, ip);
      return newId;
    });
    return { request: toRequest(await repo.findRequest(pool, 'INVESTMENT', id)), replayed: false };
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      const first = await repo.findRequestByKey(pool, 'INVESTMENT', user.id, key);
      if (first) return replayOrConflict(first, sameAsFirst);
    }
    throw err;
  }
}

async function simulateWithdrawal(user, { fundId, units }, key, ip) {
  const sameAsFirst = (r) => r.fundId === fundId && dec.cmp(r.units, units, dec.UNITS) === 0;
  const existing = await repo.findRequestByKey(pool, 'WITHDRAWAL', user.id, key);
  if (existing) return replayOrConflict(existing, sameAsFirst);
  await assertFundOpenForRequests(pool, fundId);
  await assertPendingRoom(pool, user.id);

  try {
    const id = await withTransaction(async (conn) => {
      // Lock the holding so two withdrawal requests can't both ask for the same units.
      const h = await repo.findHolding(conn, user.id, fundId, { forUpdate: true });
      if (!h || dec.cmp(h.units, '0', dec.UNITS) <= 0) throw new AppError(422, 'NO_HOLDING', 'You hold no simulated units of this fund.');
      const asked = await repo.pendingWithdrawalUnits(conn, user.id, fundId);
      const available = dec.sub(h.units, asked, dec.UNITS);
      if (dec.cmp(units, available, dec.UNITS) > 0) {
        throw new AppError(422, 'INSUFFICIENT_UNITS', `You can withdraw at most ${available} units (other pending withdrawals included).`, [
          { field: 'units', message: `At most ${available} units.` },
        ]);
      }
      const newId = await repo.insertWithdrawalRequest(conn, { userId: user.id, fundId, units, requestDate: todayInAppTimezone(), idempotencyKey: key });
      const r = await repo.findRequest(conn, 'WITHDRAWAL', newId);
      await audit(conn, user, 'WITHDRAWAL_REQUEST_SUBMITTED', r, 'WITHDRAWAL', null, { status: 'PENDING_REVIEW', units }, {}, ip);
      return newId;
    });
    return { request: toRequest(await repo.findRequest(pool, 'WITHDRAWAL', id)), replayed: false };
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      const first = await repo.findRequestByKey(pool, 'WITHDRAWAL', user.id, key);
      if (first) return replayOrConflict(first, sameAsFirst);
    }
    throw err;
  }
}

async function myRequests(user, q) {
  return (await repo.listRequests(pool, { userId: user.id, status: q.status, kind: q.kind, limit: 200 })).map((r) => toRequest(r));
}

async function getMyRequest(kind, id, user) {
  return toRequest(await getOwnRequest(kind, id, user));
}

async function cancelRequest(kind, id, user, ip) {
  await withTransaction(async (conn) => {
    const r = await getOwnRequest(kind, id, user, conn, { forUpdate: true });
    if (r.status !== 'PENDING_REVIEW') throw new AppError(409, 'REQUEST_NOT_PENDING', `This request is ${r.status.toLowerCase().replace('_', ' ')} and can no longer be cancelled.`);
    await repo.updateRequest(conn, kind, id, { status: 'CANCELLED', cancelledAt: new Date() });
    await audit(conn, user, `${kind}_REQUEST_CANCELLED`, r, kind, { status: r.status }, { status: 'CANCELLED' }, {}, ip);
  });
  return getMyRequest(kind, id, user);
}

// ---------- approval: one transaction ----------

/**
 * Applies an approved investment: NAV on or before the request date, units = amount / NAV (scale 6,
 * HALF_EVEN), holding, ledger event, request row. Must run inside the caller's transaction.
 * Used by the administrator's approval and by the seed (so seeded data follows the same rules).
 */
async function applyInvestment(conn, r, { reviewer, note = null, reviewedAt = new Date() }) {
  const nav = await repo.navOnOrBefore(conn, r.fundId, r.requestDate);
  if (!nav) throw new AppError(422, 'NO_NAV_FOR_REQUEST_DATE', `There is no published NAV on or before ${r.requestDate}, so this request cannot be valued. Reject it instead.`);
  const units = dec.unitsFor(r.amountBdt, nav.navValue);
  if (dec.cmp(units, '0', dec.UNITS) <= 0) throw new AppError(422, 'AMOUNT_TOO_SMALL', 'The amount buys less than one millionth of a unit.');
  const h = await repo.findHolding(conn, r.userId, r.fundId, { forUpdate: true });
  const unitsAfter = dec.add(h ? h.units : '0', units, dec.UNITS);
  const costAfter = dec.add(h ? h.costBdt : '0', r.amountBdt, dec.MONEY);
  await repo.upsertHolding(conn, { userId: r.userId, fundId: r.fundId, units: unitsAfter, costBdt: costAfter, dataProvenance: r.dataProvenance });
  await repo.insertEvent(conn, {
    userId: r.userId,
    fundId: r.fundId,
    kind: 'INVESTMENT',
    investmentRequestId: r.id,
    units,
    amountBdt: r.amountBdt,
    navValue: nav.navValue,
    navDate: nav.navDate,
    effectiveDate: r.requestDate,
    costChangeBdt: r.amountBdt,
    unitsAfter,
    costAfterBdt: costAfter,
    dataProvenance: r.dataProvenance,
  });
  await repo.updateRequest(conn, 'INVESTMENT', r.id, {
    status: 'APPROVED',
    navValue: nav.navValue,
    navDate: nav.navDate,
    units,
    reviewedBy: reviewer ? reviewer.id : null,
    reviewedAt,
    reviewNote: note,
  });
  return { units, navValue: nav.navValue, navDate: nav.navDate, unitsAfter, costAfter };
}

/** Applies an approved withdrawal: value = units × NAV (scale 2, HALF_EVEN), average-cost basis. */
async function applyWithdrawal(conn, r, { reviewer, note = null, reviewedAt = new Date() }) {
  const h = await repo.findHolding(conn, r.userId, r.fundId, { forUpdate: true });
  if (!h || dec.cmp(r.units, h.units, dec.UNITS) > 0) {
    throw new AppError(409, 'INSUFFICIENT_UNITS', `The investor now holds ${h ? h.units : '0'} units, fewer than the ${r.units} asked for. Reject this request.`);
  }
  const nav = await repo.navOnOrBefore(conn, r.fundId, r.requestDate);
  if (!nav) throw new AppError(422, 'NO_NAV_FOR_REQUEST_DATE', `There is no published NAV on or before ${r.requestDate}. Reject this request instead.`);
  const amount = dec.valueOf(r.units, nav.navValue);
  const costOut = dec.costRemoved(r.units, h.units, h.costBdt);
  const unitsAfter = dec.sub(h.units, r.units, dec.UNITS);
  const costAfter = dec.sub(h.costBdt, costOut, dec.MONEY);
  const realized = dec.sub(amount, costOut, dec.MONEY);
  await repo.upsertHolding(conn, { userId: r.userId, fundId: r.fundId, units: unitsAfter, costBdt: costAfter, dataProvenance: h.dataProvenance });
  await repo.insertEvent(conn, {
    userId: r.userId,
    fundId: r.fundId,
    kind: 'WITHDRAWAL',
    withdrawalRequestId: r.id,
    units: r.units,
    amountBdt: amount,
    navValue: nav.navValue,
    navDate: nav.navDate,
    effectiveDate: r.requestDate,
    costChangeBdt: dec.sub('0', costOut, dec.MONEY),
    realizedGainBdt: realized,
    unitsAfter,
    costAfterBdt: costAfter,
    dataProvenance: r.dataProvenance,
  });
  await repo.updateRequest(conn, 'WITHDRAWAL', r.id, {
    status: 'APPROVED',
    navValue: nav.navValue,
    navDate: nav.navDate,
    amountBdt: amount,
    reviewedBy: reviewer ? reviewer.id : null,
    reviewedAt,
    reviewNote: note,
  });
  return { amountBdt: amount, navValue: nav.navValue, navDate: nav.navDate, unitsAfter, costAfter, realizedGainBdt: realized };
}

async function lockPendingForReview(conn, kind, id, admin) {
  const r = await repo.findRequest(conn, kind, id, { forUpdate: true });
  if (!r) throw new AppError(404, 'REQUEST_NOT_FOUND', `Request ${id} was not found.`);
  if (r.status !== 'PENDING_REVIEW') throw new AppError(409, 'REQUEST_NOT_PENDING', `This request is already ${r.status.toLowerCase().replace('_', ' ')}.`);
  if (r.userId === admin.id) throw new AppError(403, 'CANNOT_REVIEW_OWN_REQUEST', 'Another administrator must review your own request.');
  return r;
}

async function approve(kind, id, admin, note, ip) {
  await withTransaction(async (conn) => {
    const r = await lockPendingForReview(conn, kind, id, admin);
    const result = kind === 'INVESTMENT' ? await applyInvestment(conn, r, { reviewer: admin, note }) : await applyWithdrawal(conn, r, { reviewer: admin, note });
    await audit(conn, admin, `${kind}_REQUEST_APPROVED`, r, kind, { status: 'PENDING_REVIEW' }, { status: 'APPROVED', ...result }, { note }, ip);
    await notify(conn, r.userId, {
      category: 'REQUEST',
      title: `${kind === 'INVESTMENT' ? 'Investment' : 'Withdrawal'} request approved`,
      body:
        kind === 'INVESTMENT'
          ? `${r.fundName}: Tk ${r.amountBdt} = ${result.units} simulated units at NAV ${result.navValue} (${result.navDate}).`
          : `${r.fundName}: ${r.units} units = Tk ${result.amountBdt} (simulated) at NAV ${result.navValue} (${result.navDate}).`,
      link: '/portfolio/requests',
    });
  });
  const r = await repo.findRequest(pool, kind, id);
  return toRequest(r, { admin: true });
}

async function reject(kind, id, admin, note, ip) {
  await withTransaction(async (conn) => {
    const r = await lockPendingForReview(conn, kind, id, admin);
    await repo.updateRequest(conn, kind, id, { status: 'REJECTED', reviewedBy: admin.id, reviewedAt: new Date(), reviewNote: note });
    await audit(conn, admin, `${kind}_REQUEST_REJECTED`, r, kind, { status: 'PENDING_REVIEW' }, { status: 'REJECTED' }, { note }, ip);
    await notify(conn, r.userId, {
      category: 'REQUEST',
      title: `${kind === 'INVESTMENT' ? 'Investment' : 'Withdrawal'} request not approved`,
      body: `${r.fundName}: ${note}`,
      link: '/portfolio/requests',
    });
  });
  return toRequest(await repo.findRequest(pool, kind, id), { admin: true });
}

/** Administrator queue, with the NAV that approval would use, so the reviewer sees the outcome first. */
async function adminQueue(q) {
  const rows = await repo.listRequests(pool, { status: q.status, kind: q.kind, limit: 200 });
  const out = [];
  for (const r of rows) {
    const item = toRequest(r, { admin: true });
    if (r.status === 'PENDING_REVIEW') {
      const nav = await repo.navOnOrBefore(pool, r.fundId, r.requestDate);
      item.preview = nav
        ? {
            navValue: nav.navValue,
            navDate: nav.navDate,
            ...(r.kind === 'INVESTMENT' ? { units: dec.unitsFor(r.amountBdt, nav.navValue) } : { amountBdt: dec.valueOf(r.units, nav.navValue) }),
          }
        : null;
    }
    out.push(item);
  }
  return { data: out, meta: { counts: await repo.countPending(pool) } };
}

module.exports = {
  requestLimits,
  simulateInvestment,
  simulateWithdrawal,
  myRequests,
  getMyRequest,
  cancelRequest,
  applyInvestment,
  applyWithdrawal,
  approve,
  reject,
  adminQueue,
};
