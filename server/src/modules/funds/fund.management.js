/**
 * Part 2: managing funds.
 *  - the fund manager's list of their funds and their NAV submissions
 *  - "submit for review", and the administrator's review queue (approve / reject NAVs,
 *    publish or send back funds): the four-eyes rule
 *  - dividends, watchlist-independent AMC pages
 */
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { isAdmin } = require('../../shared/roles');
const { recordAudit } = require('../../shared/audit');
const { notify, notifyWatchers } = require('../../shared/notify');
const { toIso } = require('../../shared/time');
const { todayInAppTimezone } = require('../../utils/http');
const repo = require('./fund.repository');
const funds = require('./fund.service');

// ---------- fund manager: my funds ----------

async function listManageable(user, q) {
  const rows = await repo.listManageableFunds(pool, {
    amcName: isAdmin(user) ? null : user.amcName || '__none__',
    status: q.status || null,
    search: q.search || null,
  });
  return rows.map((r) => ({
    ...funds.toListItem(r),
    status: r.status,
    reviewRequestedAt: toIso(r.reviewRequestedAt),
    reviewNote: r.reviewNote || null,
    pendingNavCount: Number(r.pendingNavCount),
    updatedAt: r.updatedAt,
  }));
}

function toSubmission(r) {
  return {
    id: Number(r.id),
    fundId: r.fundId,
    fundName: r.fundName,
    tradingCode: r.tradingCode,
    amcName: r.amcName,
    batchId: r.batchId,
    navDate: r.navDate,
    navValue: r.navValue,
    navAtCost: r.navAtCost,
    currentNavValue: r.currentNavValue ?? null, // set when this is a correction of a published NAV
    source: r.source,
    status: r.status,
    submittedBy: r.submittedBy ? { id: r.submittedBy, name: r.submittedByName, email: r.submittedByEmail } : null,
    submittedAt: toIso(r.submittedAt),
    reviewedBy: r.reviewedBy ? { id: r.reviewedBy, name: r.reviewedByName } : null,
    reviewedAt: toIso(r.reviewedAt),
    reviewNote: r.reviewNote,
  };
}

async function listFundSubmissions(fundId, user, status) {
  await funds.getManageableFund(fundId, user);
  return (await repo.listSubmissions(pool, { fundId, status })).map(toSubmission);
}

/** All NAV submissions a user may see: their AMC's (fund manager) or every one (administrator). */
async function listSubmissionsForUser(user, status) {
  const rows = await repo.listSubmissions(pool, { status: status || null, amcName: isAdmin(user) ? null : user.amcName || '__none__' });
  return rows.map(toSubmission);
}

/** A fund manager asks an administrator to publish a draft fund. */
async function submitForReview(fundId, user) {
  const fund = await funds.getManageableFund(fundId, user);
  if (fund.status !== 'DRAFT') throw new AppError(409, 'NOT_A_DRAFT', 'Only a draft fund can be submitted for review.');
  if (fund.reviewRequestedAt) throw new AppError(409, 'ALREADY_SUBMITTED', 'This fund is already waiting for review.');
  const published = await repo.countNav(pool, fundId);
  const pending = (await repo.listSubmissions(pool, { fundId, status: 'PENDING', limit: 1 })).length;
  if (published + pending === 0) {
    throw new AppError(422, 'FUND_HAS_NO_NAV', 'Add at least one NAV value before submitting the fund for review.');
  }
  await withTransaction(async (conn) => {
    await repo.setReviewRequest(conn, fundId, { requestedAt: new Date(), note: null });
    await recordAudit(conn, { actor: user, action: 'FUND_SUBMITTED_FOR_REVIEW', targetType: 'FUND', targetId: fundId, metadata: { name: fund.name } });
  });
  return funds.getFundDetail(fundId, user);
}

// ---------- administrator: review queue ----------

async function reviewQueue() {
  const [submissions, waiting, counts] = await Promise.all([
    repo.listSubmissions(pool, { status: 'PENDING', limit: 500 }),
    repo.listFundsWaitingForReview(pool),
    repo.countPendingReviews(pool),
  ]);
  return {
    counts,
    navSubmissions: submissions.map(toSubmission),
    funds: waiting.map((r) => ({
      ...funds.toListItem(r),
      status: r.status,
      reviewRequestedAt: toIso(r.reviewRequestedAt),
      publishedNavCount: Number(r.publishedNavCount),
      pendingNavCount: Number(r.pendingNavCount),
    })),
  };
}

const reviewCounts = () => repo.countPendingReviews(pool);

/** Loads pending submissions under a row lock and checks the four-eyes rule. */
async function lockPending(conn, ids, reviewer) {
  const rows = await repo.findSubmissionsForUpdate(conn, ids);
  const found = new Set(rows.map((r) => Number(r.id)));
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length) throw new AppError(404, 'SUBMISSION_NOT_FOUND', `NAV submission ${missing.join(', ')} was not found.`);
  const decided = rows.filter((r) => r.status !== 'PENDING');
  if (decided.length) {
    throw new AppError(409, 'ALREADY_REVIEWED', `Already reviewed: ${decided.map((r) => `#${r.id} (${r.status.toLowerCase()})`).join(', ')}.`);
  }
  if (rows.some((r) => r.submittedBy === reviewer.id)) {
    throw new AppError(403, 'CANNOT_REVIEW_OWN_SUBMISSION', 'You cannot review a NAV you submitted yourself. Another administrator must review it.');
  }
  return rows;
}

async function approveNav(ids, reviewer, note = null) {
  return withTransaction(async (conn) => {
    const rows = await lockPending(conn, ids, reviewer);
    const byFund = new Map();
    for (const r of rows) byFund.set(r.fundId, [...(byFund.get(r.fundId) || []), r]);

    const results = [];
    for (const [fundId, list] of byFund) {
      const fund = await repo.findFundById(conn, fundId, { forUpdate: true });
      await repo.insertNavRows(
        conn,
        fundId,
        list.map((r) => ({
          navDate: r.navDate,
          navValue: r.navValue,
          navAtCost: r.navAtCost,
          source: r.source || 'Submitted by the fund manager',
          dataProvenance: fund.dataProvenance,
        })),
        { upsert: true, userId: list[0].submittedBy },
      );
      const summary = await funds.refreshFundSummary(conn, fundId);
      await recordAudit(conn, {
        actor: reviewer,
        action: 'NAV_APPROVED',
        targetType: 'FUND',
        targetId: fundId,
        metadata: {
          name: fund.name,
          submissionIds: list.map((r) => Number(r.id)),
          submittedBy: list[0].submittedBy,
          values: list.slice(0, 50).map((r) => ({ navDate: r.navDate, navValue: r.navValue })),
          note,
        },
      });
      await notify(conn, list[0].submittedBy, {
        category: 'FUND_REVIEW',
        title: `NAV approved for ${fund.name}`,
        body: `${list.length} NAV value${list.length === 1 ? '' : 's'} published${note ? `. Note: ${note}` : ''}.`,
        link: `/manage/funds/${fundId}`,
      });
      if (fund.status === 'PUBLISHED') await notifyWatchers(conn, fundId, fund.name, summary);
      results.push({ fundId, fundName: fund.name, approved: list.length, latestNav: summary.latestNav, latestNavDate: summary.latestNavDate });
    }
    await repo.markSubmissions(conn, ids, { status: 'APPROVED', reviewedBy: reviewer.id, note });
    return { approved: ids.length, funds: results };
  });
}

async function rejectNav(ids, reviewer, note) {
  return withTransaction(async (conn) => {
    const rows = await lockPending(conn, ids, reviewer);
    await repo.markSubmissions(conn, ids, { status: 'REJECTED', reviewedBy: reviewer.id, note });
    const fundIds = [...new Set(rows.map((r) => r.fundId))];
    for (const fundId of fundIds) {
      const list = rows.filter((r) => r.fundId === fundId);
      await recordAudit(conn, {
        actor: reviewer,
        action: 'NAV_REJECTED',
        targetType: 'FUND',
        targetId: fundId,
        metadata: {
          submissionIds: list.map((r) => Number(r.id)),
          submittedBy: list[0].submittedBy,
          values: list.slice(0, 50).map((r) => ({ navDate: r.navDate, navValue: r.navValue })),
          note,
        },
      });
      await notify(conn, list[0].submittedBy, {
        category: 'FUND_REVIEW',
        title: 'NAV not approved',
        body: `${list.length} NAV value${list.length === 1 ? '' : 's'} sent back. Reason: ${note}`,
        link: `/manage/funds/${fundId}`,
      });
    }
    return { rejected: ids.length };
  });
}

/** Sends a draft fund back to its fund manager with a note, instead of publishing it. */
async function returnFund(fundId, reviewer, note) {
  const fund = await repo.findFundById(pool, fundId);
  if (!fund) throw new AppError(404, 'FUND_NOT_FOUND', `Fund ${fundId} was not found.`);
  if (fund.status !== 'DRAFT' || !fund.reviewRequestedAt) {
    throw new AppError(409, 'NOT_WAITING_FOR_REVIEW', 'This fund is not waiting for review.');
  }
  if (fund.createdBy === reviewer.id) {
    throw new AppError(403, 'CANNOT_REVIEW_OWN_SUBMISSION', 'You cannot review a fund you created yourself.');
  }
  await withTransaction(async (conn) => {
    await repo.setReviewRequest(conn, fundId, { requestedAt: null, note });
    await recordAudit(conn, { actor: reviewer, action: 'FUND_RETURNED', targetType: 'FUND', targetId: fundId, metadata: { name: fund.name, note } });
    await notify(conn, fund.createdBy, { category: 'FUND_REVIEW', title: `${fund.name} was sent back`, body: note, link: `/manage/funds/${fundId}` });
  });
  return { id: fundId, status: 'DRAFT', reviewNote: note };
}

// ---------- dividends ----------

function toDividend(d) {
  return {
    id: d.id,
    fundId: d.fundId,
    financialYear: d.financialYear,
    ratePct: d.ratePct,
    kind: d.kind,
    recordDate: d.recordDate,
    note: d.note,
    source: d.source,
    sourceUrl: d.sourceUrl,
    dataProvenance: d.dataProvenance,
  };
}

async function listDividends(fundId, user) {
  await funds.getVisibleFund(fundId, user);
  return (await repo.listDividends(pool, fundId)).map(toDividend);
}

async function addDividend(fundId, body, user) {
  const fund = await funds.getManageableFund(fundId, user);
  if (body.recordDate && body.recordDate > todayInAppTimezone()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', [{ field: 'recordDate', message: 'The record date cannot be in the future.' }]);
  }
  const dataProvenance = fund.dataProvenance;
  if (dataProvenance === 'SOURCED' && !body.source) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Say where this dividend was published.', [
      { field: 'source', message: 'Required for a fund with sourced data (e.g. "DSE news, 12 Oct 2026").' },
    ]);
  }
  try {
    const id = await withTransaction(async (conn) => {
      const newId = await repo.insertDividend(conn, fundId, { ...body, dataProvenance, createdBy: user.id });
      await recordAudit(conn, {
        actor: user,
        action: 'DIVIDEND_ADDED',
        targetType: 'FUND',
        targetId: fundId,
        metadata: { name: fund.name, financialYear: body.financialYear, ratePct: body.ratePct, kind: body.kind },
      });
      return newId;
    });
    return toDividend(await repo.findDividend(pool, fundId, id));
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      throw new AppError(409, 'DUPLICATE_DIVIDEND_YEAR', `A dividend for ${body.financialYear} is already recorded.`, [
        { field: 'financialYear', message: 'Already recorded. Delete it first to change it.' },
      ]);
    }
    throw err;
  }
}

async function deleteDividend(fundId, dividendId, user) {
  const fund = await funds.getManageableFund(fundId, user);
  const d = await repo.findDividend(pool, fundId, dividendId);
  if (!d) throw new AppError(404, 'DIVIDEND_NOT_FOUND', `Dividend ${dividendId} was not found for fund ${fundId}.`);
  await withTransaction(async (conn) => {
    await repo.deleteDividend(conn, dividendId);
    await recordAudit(conn, {
      actor: user,
      action: 'DIVIDEND_DELETED',
      targetType: 'FUND',
      targetId: fundId,
      metadata: { name: fund.name, financialYear: d.financialYear, before: { ratePct: d.ratePct }, after: { ratePct: null } },
    });
  });
  return { deletedId: dividendId };
}

// ---------- asset management companies ----------

function toAmc(r) {
  return {
    name: r.amcName,
    fullName: r.fullName || null,
    website: r.website || null,
    sourceNote: r.sourceNote || null,
    fundCount: Number(r.fundCount),
    openEndCount: Number(r.openEndCount),
    closedEndCount: Number(r.closedEndCount),
    categories: r.categories ? r.categories.split('|') : [],
    totalNetAssetsBdt: r.totalNetAssetsBdt,
    fundsWithNetAssets: Number(r.fundsWithNetAssets),
    latestNavDate: r.latestNavDate,
  };
}

async function listAmcs() {
  return (await repo.listAmcs(pool)).map(toAmc);
}

async function getAmc(name) {
  const [row] = await repo.listAmcs(pool, name);
  if (!row) throw new AppError(404, 'AMC_NOT_FOUND', `No published funds are managed by "${name}".`);
  const list = await repo.listPublishedFundsOfAmc(pool, name);
  return { ...toAmc(row), funds: list.map(funds.toListItem) };
}

module.exports = {
  listManageable,
  listFundSubmissions,
  listSubmissionsForUser,
  submitForReview,
  reviewQueue,
  reviewCounts,
  approveNav,
  rejectNav,
  returnFund,
  listDividends,
  addDividend,
  deleteDividend,
  listAmcs,
  getAmc,
};
