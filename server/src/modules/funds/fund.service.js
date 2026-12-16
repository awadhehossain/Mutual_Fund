/**
 * Business rules for the Mutual Fund Marketplace.
 * Controllers call these functions; these functions call the repository for SQL.
 */
const { hasRole, isAdmin } = require('../../shared/roles');
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const env = require('../../config/env');
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { todayInAppTimezone } = require('../../utils/http');
const repo = require('./fund.repository');
const analytics = require('./analytics');

const NAV_RANGE_MONTHS = Object.freeze({ '1M': 1, '3M': 3, '6M': 6, '1Y': 12, '3Y': 36, '5Y': 60 });

// Allowed status changes. Anything else returns 409.
const STATUS_TRANSITIONS = Object.freeze({
  DRAFT: ['PUBLISHED', 'ARCHIVED'],
  PUBLISHED: ['DRAFT', 'ARCHIVED'],
  ARCHIVED: ['DRAFT'],
});

const PRICE_RETURN_NOTE = 'Price returns calculated from NAV. Dividends and other distributions are not included.';

// ---------- permissions ----------

/** ADMIN can manage every fund; a FUND_MANAGER only funds whose amcName matches theirs. */
function canManage(user, fund) {
  if (!user || !fund) return false;
  if (isAdmin(user)) return true;
  return hasRole(user, 'FUND_MANAGER') && Boolean(user.amcName) && user.amcName === fund.amcName;
}

function assertCanManage(user, fund) {
  if (!user) throw new AppError(401, 'AUTH_REQUIRED', 'You need to sign in to do this.');
  if (!canManage(user, fund)) {
    throw new AppError(403, 'FORBIDDEN_AMC', 'You can only manage funds that belong to your own AMC.');
  }
}

/** Unpublished funds look "not found" to the public, so their existence is not revealed. */
async function getVisibleFund(id, user, db = pool) {
  const fund = await repo.findFundById(db, id);
  if (!fund || (fund.status !== 'PUBLISHED' && !canManage(user, fund))) {
    throw new AppError(404, 'FUND_NOT_FOUND', `Fund ${id} was not found.`);
  }
  return fund;
}

async function getManageableFund(id, user, db = pool) {
  const fund = await repo.findFundById(db, id);
  if (!fund) throw new AppError(404, 'FUND_NOT_FOUND', `Fund ${id} was not found.`);
  assertCanManage(user, fund);
  return fund;
}

// ---------- DTOs ----------

function toListItem(f) {
  return {
    id: f.id,
    name: f.name,
    tradingCode: f.tradingCode,
    amcName: f.amcName,
    category: f.category,
    fundType: f.fundType,
    riskLevel: f.riskLevel,
    inceptionDate: f.inceptionDate,
    currency: f.currency,
    latestNav: f.latestNav,
    latestNavDate: f.latestNavDate,
    return1YPct: f.return1YPct,
    aumBdt: f.aumBdt,
    aumAsOf: f.aumAsOf,
    expenseRatioPct: f.expenseRatioPct,
    dataProvenance: f.dataProvenance,
  };
}

function toDetail(f, latestRows = []) {
  const [latest, previous] = latestRows;
  let navChange = null;
  if (latest && previous) {
    navChange = {
      previousNav: previous.navValue,
      previousNavDate: previous.navDate,
      changePct: analytics.round((Number(latest.navValue) / Number(previous.navValue) - 1) * 100, 4),
    };
  }
  return {
    ...toListItem(f),
    latestNavAtCost: latest ? latest.navAtCost ?? null : null,
    latestNavSource: latest ? latest.source ?? null : null,
    faceValue: f.faceValue,
    minInvestmentBdt: f.minInvestmentBdt,
    benchmarkName: f.benchmarkName,
    objective: f.objective,
    description: f.description,
    riskDisclosure: f.riskDisclosure,
    status: f.status,
    sourceNote: f.sourceNote,
    navChange,
    updatedAt: f.updatedAt,
  };
}

function toDocument(d) {
  return {
    id: d.id,
    fundId: d.fundId,
    title: d.title,
    docType: d.docType,
    publishedDate: d.publishedDate,
    originalFileName: d.originalFileName,
    mimeType: d.mimeType,
    sizeBytes: Number(d.sizeBytes),
    dataProvenance: d.dataProvenance,
    downloadUrl: `${env.apiPrefix}/funds/${d.fundId}/documents/${d.id}/download`,
  };
}

const toNumberOrNull = (v) => (v === null || v === undefined ? null : Number(v));

// ---------- cached summary ----------

/**
 * Recalculates funds.latestNav, latestNavDate and return1YPct from navHistory.
 * Always call it inside the same transaction as the NAV change.
 */
async function refreshFundSummary(db, fundId) {
  const series = await repo.getNavSeries(db, fundId);
  let summary = { latestNav: null, latestNavDate: null, return1YPct: null };
  if (series.length) {
    const points = analytics.normalize(series);
    const latest = series[series.length - 1];
    summary = {
      latestNav: latest.navValue,
      latestNavDate: latest.navDate,
      return1YPct: analytics.periodReturn(points, 12, '1Y').returnPct,
    };
  }
  await repo.updateFundSummary(db, fundId, summary);
  return summary;
}

// ---------- read ----------

async function listFunds(q) {
  const sortKey = q.sort || 'name';
  if (!Object.prototype.hasOwnProperty.call(repo.SORT_COLUMNS, sortKey)) {
    const allowed = Object.keys(repo.SORT_COLUMNS).join(', ');
    throw new AppError(400, 'INVALID_SORT_FIELD', `sort must be one of: ${allowed}.`, [
      { field: 'sort', message: `Allowed values: ${allowed}` },
    ]);
  }
  if (q.minReturn1Y !== undefined && q.maxReturn1Y !== undefined && q.minReturn1Y > q.maxReturn1Y) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', [
      { field: 'minReturn1Y', message: 'minReturn1Y must not be greater than maxReturn1Y' },
    ]);
  }
  const { rows, total } = await repo.listPublishedFunds(pool, {
    filters: q,
    sortColumn: repo.SORT_COLUMNS[sortKey],
    order: q.order,
    limit: q.limit,
    offset: (q.page - 1) * q.limit,
  });
  return {
    items: rows.map(toListItem),
    meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit), sort: sortKey, order: q.order },
  };
}

async function getFilters() {
  const opts = await repo.getFilterOptions(pool);
  return {
    categories: opts.categories,
    amcs: opts.amcs,
    fundTypes: opts.fundTypes,
    riskLevels: opts.riskLevels,
    ranges: {
      minReturn1Y: toNumberOrNull(opts.ranges.minReturn1Y),
      maxReturn1Y: toNumberOrNull(opts.ranges.maxReturn1Y),
      maxExpenseRatio: toNumberOrNull(opts.ranges.maxExpenseRatio),
    },
  };
}

async function getFundDetail(id, user) {
  const fund = await getVisibleFund(id, user);
  const latestRows = await repo.getLatestNavRows(pool, id, 2);
  return toDetail(fund, latestRows);
}

async function getNavHistory(id, q, user) {
  const fund = await getVisibleFund(id, user);
  let { from, to } = q;
  let range = 'CUSTOM';
  if (!from && !to) {
    range = q.range || 'ALL';
    if (range !== 'ALL' && fund.latestNavDate) {
      to = fund.latestNavDate;
      const target = analytics.addMonths(to, -NAV_RANGE_MONTHS[range]);
      // Start from the last NAV on or before the target date, exactly like the performance
      // table does, so the chart and the period return always agree.
      from = (await repo.findNavDateOnOrBefore(pool, id, target)) || target;
    }
  }
  const rows = await repo.getNavSeries(pool, id, { from, to });
  const points = rows.map((r) => ({ id: r.id, navDate: r.navDate, navValue: r.navValue, navAtCost: r.navAtCost, source: r.source }));
  return {
    fundId: id,
    currency: fund.currency,
    dataProvenance: fund.dataProvenance,
    range,
    from: points.length ? points[0].navDate : from || null,
    to: points.length ? points[points.length - 1].navDate : to || null,
    count: points.length,
    points,
  };
}

async function getPerformance(id, user) {
  const fund = await getVisibleFund(id, user);
  const series = await repo.getNavSeries(pool, id);
  return {
    fundId: id,
    basis: 'PRICE_RETURN',
    note: PRICE_RETURN_NOTE,
    dataProvenance: fund.dataProvenance,
    ...analytics.computePerformance(series),
  };
}

async function compareFunds(ids, user) {
  const rows = await repo.findFundsByIds(pool, ids);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const missing = ids.filter((id) => {
    const f = byId.get(id);
    return !f || (f.status !== 'PUBLISHED' && !canManage(user, f));
  });
  if (missing.length) {
    throw new AppError(404, 'FUND_NOT_FOUND', `These funds were not found: ${missing.join(', ')}.`);
  }

  const pointLists = await Promise.all(ids.map(async (id) => analytics.normalize(await repo.getNavSeries(pool, id))));
  const period = analytics.overlapRange(pointLists);

  const funds = ids.map((id, i) => {
    const f = byId.get(id);
    const { frequency, periodsPerYear } = analytics.detectFrequency(pointLists[i]);
    let metrics;
    let observationsInPeriod = 0;
    if (period) {
      const window = analytics.sliceByDate(pointLists[i], period.from, period.to);
      observationsInPeriod = window.length;
      metrics = analytics.computeWindowMetrics(window, periodsPerYear);
    } else {
      metrics = {
        totalReturnPct: null,
        annualizedReturnPct: null,
        volatilityPct: null,
        maxDrawdownPct: null,
        periods: [],
        reasons: { totalReturn: analytics.REASONS.NO_OVERLAPPING_PERIOD },
      };
    }
    return {
      ...toListItem(f),
      faceValue: f.faceValue,
      minInvestmentBdt: f.minInvestmentBdt,
      benchmarkName: f.benchmarkName,
      firstNavDate: pointLists[i].length ? pointLists[i][0].date : null,
      frequency,
      observationsInPeriod,
      metrics,
    };
  });

  const chart = period
    ? analytics.mergeForChart(
      ids.map((id, i) => ({ id, points: analytics.rebase(analytics.sliceByDate(pointLists[i], period.from, period.to)) })),
    )
    : [];

  return {
    period,
    reason: period ? null : analytics.REASONS.NO_OVERLAPPING_PERIOD,
    basis: 'PRICE_RETURN',
    note: `${PRICE_RETURN_NOTE} All metrics use only the period shared by every selected fund.`,
    funds,
    chart,
  };
}

// ---------- write: funds ----------

function assertNotFuture(fields, today, values) {
  for (const key of ['inceptionDate', 'aumAsOf']) {
    if (values[key] && values[key] > today) fields.push({ field: key, message: `${key} cannot be in the future` });
  }
}

function duplicateNameError(err) {
  if (err && err.code === 'ER_DUP_ENTRY') {
    const byCode = String(err.message || '').includes('uq_funds_trading_code');
    return new AppError(
      409,
      byCode ? 'DUPLICATE_TRADING_CODE' : 'DUPLICATE_FUND_NAME',
      byCode ? 'A fund with this trading code already exists.' : 'A fund with this name already exists.',
      [{ field: byCode ? 'tradingCode' : 'name', message: 'This value is already used' }],
    );
  }
  return err;
}

async function createFund(body, user) {
  if (!isAdmin(user) && body.amcName !== user.amcName) {
    throw new AppError(403, 'FORBIDDEN_AMC', 'A fund manager can only create funds for their own AMC.');
  }
  const fields = [];
  assertNotFuture(fields, todayInAppTimezone(), body);
  if (fields.length) throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', fields);
  let id;
  try {
    id = await repo.insertFund(pool, body);
  } catch (err) {
    throw duplicateNameError(err);
  }
  return getFundDetail(id, user);
}

async function updateFund(id, body, user) {
  const fund = await getManageableFund(id, user);
  if (!isAdmin(user) && body.amcName !== fund.amcName) {
    throw new AppError(403, 'FORBIDDEN_AMC', 'A fund manager cannot move a fund to another AMC.');
  }
  const fields = [];
  assertNotFuture(fields, todayInAppTimezone(), body);
  const firstNavDate = await repo.findFirstNavDate(pool, id);
  if (firstNavDate && body.inceptionDate && body.inceptionDate > firstNavDate) {
    fields.push({ field: 'inceptionDate', message: `inceptionDate cannot be after the first NAV date (${firstNavDate})` });
  }
  if (fields.length) throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', fields);
  try {
    await repo.updateFund(pool, id, body);
  } catch (err) {
    throw duplicateNameError(err);
  }
  return getFundDetail(id, user);
}

async function changeStatus(id, status, user) {
  const fund = await getManageableFund(id, user);
  if (fund.status === status) {
    throw new AppError(409, 'STATUS_UNCHANGED', `The fund is already ${status}.`);
  }
  if (!STATUS_TRANSITIONS[fund.status].includes(status)) {
    throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Cannot change status from ${fund.status} to ${status}.`);
  }
  if (status === 'PUBLISHED') {
    if (!isAdmin(user)) throw new AppError(403, 'PUBLISH_REQUIRES_ADMIN', 'Only an administrator can publish a fund.');
    if ((await repo.countNav(pool, id)) === 0) {
      throw new AppError(422, 'FUND_HAS_NO_NAV', 'Add at least one NAV value before publishing this fund.');
    }
  }
  await repo.updateFundStatus(pool, id, status);
  return { id, previousStatus: fund.status, status };
}

/** DELETE never removes rows: it archives the fund so its NAV history and documents are kept. */
async function archiveFund(id, user) {
  const fund = await getManageableFund(id, user);
  if (fund.status !== 'ARCHIVED') await repo.updateFundStatus(pool, id, 'ARCHIVED');
  return { id, previousStatus: fund.status, status: 'ARCHIVED' };
}

// ---------- write: NAV ----------

/** Checks NAV dates against today and the fund's inception date. Returns field errors. */
function checkNavDates(rows, fund, today) {
  const fields = [];
  const seen = new Set();
  rows.forEach((r, i) => {
    if (r.navDate > today) fields.push({ field: `${i}.navDate`, message: `${r.navDate} is in the future` });
    if (fund.inceptionDate && r.navDate < fund.inceptionDate) {
      fields.push({ field: `${i}.navDate`, message: `${r.navDate} is before the fund's inception date (${fund.inceptionDate})` });
    }
    if (seen.has(r.navDate)) fields.push({ field: `${i}.navDate`, message: `${r.navDate} appears more than once in this request` });
    seen.add(r.navDate);
  });
  return fields;
}

async function addNav(id, rows, mode, user) {
  const fund = await getManageableFund(id, user);
  const fields = checkNavDates(rows, fund, todayInAppTimezone());
  if (fields.length) throw new AppError(400, 'VALIDATION_ERROR', 'Some NAV rows are invalid.', fields);

  return withTransaction(async (conn) => {
    // Lock the fund row so two NAV uploads for the same fund can't interleave their summary refresh.
    await repo.findFundById(conn, id, { forUpdate: true });
    const existing = await repo.findExistingNavDates(conn, id, rows.map((r) => r.navDate));
    if (mode === 'insert' && existing.length) {
      throw new AppError(
        409,
        'DUPLICATE_NAV_DATE',
        `A NAV already exists for: ${existing.join(', ')}. Send ?mode=upsert to overwrite.`,
        existing.map((d) => ({ field: 'navDate', message: d })),
      );
    }
    await repo.insertNavRows(conn, id, rows, { upsert: mode === 'upsert', userId: user.id });
    const summary = await refreshFundSummary(conn, id);
    return {
      fundId: id,
      mode,
      received: rows.length,
      inserted: rows.length - existing.length,
      updated: mode === 'upsert' ? existing.length : 0,
      summary,
    };
  });
}

async function updateNav(id, navId, body, user) {
  await getManageableFund(id, user);
  return withTransaction(async (conn) => {
    await repo.findFundById(conn, id, { forUpdate: true });
    const nav = await repo.findNavById(conn, id, navId);
    if (!nav) throw new AppError(404, 'NAV_NOT_FOUND', `NAV row ${navId} was not found for fund ${id}.`);
    await repo.updateNav(conn, navId, body);
    const summary = await refreshFundSummary(conn, id);
    const updated = await repo.findNavById(conn, id, navId);
    return { nav: updated, summary };
  });
}

async function deleteNav(id, navId, user) {
  await getManageableFund(id, user);
  return withTransaction(async (conn) => {
    await repo.findFundById(conn, id, { forUpdate: true });
    const nav = await repo.findNavById(conn, id, navId);
    if (!nav) throw new AppError(404, 'NAV_NOT_FOUND', `NAV row ${navId} was not found for fund ${id}.`);
    await repo.deleteNav(conn, navId);
    const summary = await refreshFundSummary(conn, id);
    return { deletedId: navId, navDate: nav.navDate, summary };
  });
}

/** Parses "navDate,navValue" CSV text. Returns accepted rows and a reason for every rejected line. */
function parseNavCsv(text, fund, today) {
  const accepted = [];
  const rejected = [];
  const seen = new Set();
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  lines.forEach((raw, idx) => {
    const line = idx + 1;
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (idx === 0 && /navdate/i.test(trimmed)) return; // header row
    const [dateRaw = '', valueRaw = ''] = trimmed.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
    const reject = (reason) => rejected.push({ line, raw: trimmed.slice(0, 100), reason });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw) || Number.isNaN(Date.parse(`${dateRaw}T00:00:00Z`))) {
      return reject('navDate must use the format YYYY-MM-DD');
    }
    if (!/^\d{1,15}(\.\d{1,4})?$/.test(valueRaw) || Number(valueRaw) <= 0) {
      return reject('navValue must be a number greater than 0 with at most 4 decimal places');
    }
    if (dateRaw > today) return reject('navDate is in the future');
    if (fund.inceptionDate && dateRaw < fund.inceptionDate) return reject(`navDate is before the inception date (${fund.inceptionDate})`);
    if (seen.has(dateRaw)) return reject('navDate appears more than once in this file');
    seen.add(dateRaw);
    accepted.push({ line, navDate: dateRaw, navValue: valueRaw, source: 'CSV import', dataProvenance: fund.dataProvenance });
    return undefined;
  });
  return { accepted, rejected };
}

async function importNavCsv(id, file, mode, user) {
  const fund = await getManageableFund(id, user);
  if (!file) throw new AppError(400, 'FILE_REQUIRED', 'Attach a CSV file in a field named "file".');
  const parsed = parseNavCsv(file.buffer.toString('utf8'), fund, todayInAppTimezone());
  if (parsed.accepted.length + parsed.rejected.length > 5000) {
    throw new AppError(400, 'TOO_MANY_ROWS', 'A CSV import can contain at most 5000 rows.');
  }

  return withTransaction(async (conn) => {
    await repo.findFundById(conn, id, { forUpdate: true });
    let rows = parsed.accepted;
    const rejected = [...parsed.rejected];
    if (mode === 'insert' && rows.length) {
      const existing = new Set(await repo.findExistingNavDates(conn, id, rows.map((r) => r.navDate)));
      rows = rows.filter((r) => {
        if (!existing.has(r.navDate)) return true;
        rejected.push({ line: r.line, raw: `${r.navDate},${r.navValue}`, reason: 'A NAV already exists for this date (use mode=upsert to overwrite)' });
        return false;
      });
    }
    if (rows.length) await repo.insertNavRows(conn, id, rows, { upsert: mode === 'upsert', userId: user.id });
    const summary = rows.length ? await refreshFundSummary(conn, id) : null;
    rejected.sort((a, b) => a.line - b.line);
    return {
      fundId: id,
      mode,
      acceptedCount: rows.length,
      rejectedCount: rejected.length,
      accepted: rows.map((r) => ({ line: r.line, navDate: r.navDate, navValue: r.navValue })),
      rejected,
      summary,
    };
  });
}

// ---------- documents ----------

function safeOriginalName(name) {
  // eslint-disable-next-line no-control-regex
  const base = path.basename(String(name || 'document.pdf')).replace(/[\u0000-\u001f"\\]/g, '').trim();
  return (base || 'document.pdf').slice(0, 255);
}

async function listDocuments(id, user) {
  await getVisibleFund(id, user);
  const rows = await repo.listDocuments(pool, id);
  return rows.map(toDocument);
}

async function uploadDocument(id, file, body, user) {
  await getManageableFund(id, user);
  if (!file) throw new AppError(400, 'FILE_REQUIRED', 'Attach a PDF file in a field named "file".');
  // Check the real content, not the extension: every PDF starts with "%PDF-".
  if (file.buffer.length < 5 || file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'Only PDF files are allowed. This file is not a real PDF.');
  }
  const storedFileName = `${crypto.randomUUID()}.pdf`;
  const filePath = path.join(env.uploadDir, storedFileName);
  await fs.mkdir(env.uploadDir, { recursive: true });
  await fs.writeFile(filePath, file.buffer, { flag: 'wx' });
  try {
    const docId = await repo.insertDocument(pool, {
      fundId: id,
      title: body.title,
      docType: body.docType,
      publishedDate: body.publishedDate ?? null,
      storedFileName,
      originalFileName: safeOriginalName(file.originalname),
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      dataProvenance: body.dataProvenance,
      uploadedBy: user.id,
    });
    return toDocument(await repo.findDocument(pool, id, docId));
  } catch (err) {
    await fs.rm(filePath, { force: true }); // don't leave an orphan file behind
    throw err;
  }
}

async function getDocumentFile(id, docId, user) {
  await getVisibleFund(id, user);
  const doc = await repo.findDocument(pool, id, docId);
  if (!doc) throw new AppError(404, 'DOCUMENT_NOT_FOUND', `Document ${docId} was not found for fund ${id}.`);
  const filePath = path.resolve(env.uploadDir, doc.storedFileName);
  if (!filePath.startsWith(env.uploadDir + path.sep)) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document file was not found.');
  }
  try {
    await fs.access(filePath);
  } catch {
    throw new AppError(404, 'FILE_MISSING', 'The document record exists, but its file is missing on the server.');
  }
  return { filePath, doc };
}

async function deleteDocument(id, docId, user) {
  await getManageableFund(id, user);
  const doc = await repo.findDocument(pool, id, docId);
  if (!doc) throw new AppError(404, 'DOCUMENT_NOT_FOUND', `Document ${docId} was not found for fund ${id}.`);
  await repo.deleteDocument(pool, docId);
  await fs.rm(path.join(env.uploadDir, doc.storedFileName), { force: true });
  return { deletedId: docId };
}

module.exports = {
  canManage,
  refreshFundSummary,
  parseNavCsv,
  listFunds,
  getFilters,
  getFundDetail,
  getNavHistory,
  getPerformance,
  compareFunds,
  createFund,
  updateFund,
  changeStatus,
  archiveFund,
  addNav,
  updateNav,
  deleteNav,
  importNavCsv,
  listDocuments,
  uploadDocument,
  getDocumentFile,
  deleteDocument,
};
