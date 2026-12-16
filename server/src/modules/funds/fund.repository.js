/**
 * All SQL for the funds module lives here.
 * Every function takes `db` first: the pool for single queries, or a connection inside a transaction.
 * We use db.query() with ? placeholders: mysql2 escapes every value, and arrays expand for IN (?).
 */
const { escapeLike } = require('../../utils/http');

// ORDER BY cannot use ? placeholders, so sort keys are mapped to real columns here.
// Anything not in this object is rejected before it reaches SQL.
const SORT_COLUMNS = Object.freeze({
  name: 'f.name',
  latestNav: 'f.latestNav',
  return1Y: 'f.return1YPct',
  aum: 'f.aumBdt',
  inceptionDate: 'f.inceptionDate',
});

const FUND_COLUMNS = `
  f.id, f.name, f.tradingCode, f.amcName, f.category, f.fundType, f.riskLevel, f.inceptionDate, f.currency,
  f.faceValue, f.aumBdt, f.aumAsOf, f.expenseRatioPct, f.minInvestmentBdt, f.benchmarkName,
  f.objective, f.description, f.riskDisclosure, f.status, f.dataProvenance, f.sourceNote,
  f.latestNav, f.latestNavDate, f.return1YPct, f.createdAt, f.updatedAt,
  f.reviewRequestedAt, f.reviewNote, f.createdBy, f.updatedBy,
  (f.objective IS NOT NULL AND f.objective <> '') AS hasObjective,
  (f.benchmarkName IS NOT NULL AND f.benchmarkName <> '') AS hasBenchmark,
  (SELECT n.navAtCost FROM navHistory n WHERE n.fundId = f.id ORDER BY n.navDate DESC LIMIT 1) AS latestNavAtCost,
  (SELECT COUNT(*) FROM fundDocuments d WHERE d.fundId = f.id) AS documentCount,
  (SELECT COUNT(*) FROM fundDividends v WHERE v.fundId = f.id) AS dividendCount`;

const LIST_COLUMNS = `
  f.id, f.name, f.tradingCode, f.amcName, f.category, f.fundType, f.riskLevel, f.inceptionDate, f.currency,
  f.aumBdt, f.aumAsOf, f.expenseRatioPct, f.minInvestmentBdt, f.status, f.dataProvenance,
  f.latestNav, f.latestNavDate, f.return1YPct,
  (f.objective IS NOT NULL AND f.objective <> '') AS hasObjective,
  (f.benchmarkName IS NOT NULL AND f.benchmarkName <> '') AS hasBenchmark,
  (SELECT n.navAtCost FROM navHistory n WHERE n.fundId = f.id ORDER BY n.navDate DESC LIMIT 1) AS latestNavAtCost,
  (SELECT COUNT(*) FROM fundDocuments d WHERE d.fundId = f.id) AS documentCount,
  (SELECT COUNT(*) FROM fundDividends v WHERE v.fundId = f.id) AS dividendCount`;

const WRITABLE_FUND_FIELDS = [
  'name', 'tradingCode', 'amcName', 'category', 'fundType', 'riskLevel', 'inceptionDate', 'currency', 'faceValue',
  'aumBdt', 'aumAsOf', 'expenseRatioPct', 'minInvestmentBdt', 'benchmarkName', 'objective',
  'description', 'riskDisclosure', 'dataProvenance', 'sourceNote', 'createdBy', 'updatedBy',
];

function buildListWhere(filters) {
  const where = ["f.status = 'PUBLISHED'"];
  const params = [];
  if (filters.search) {
    const like = `%${escapeLike(filters.search)}%`;
    where.push('(f.name LIKE ? OR f.amcName LIKE ? OR f.tradingCode LIKE ?)');
    params.push(like, like, like);
  }
  if (filters.category && filters.category.length) {
    where.push('f.category IN (?)');
    params.push(filters.category);
  }
  if (filters.amc && filters.amc.length) {
    where.push('f.amcName IN (?)');
    params.push(filters.amc);
  }
  if (filters.fundType) {
    where.push('f.fundType = ?');
    params.push(filters.fundType);
  }
  if (filters.riskLevel) {
    where.push('f.riskLevel = ?');
    params.push(filters.riskLevel);
  }
  if (filters.minReturn1Y !== undefined) {
    where.push('f.return1YPct >= ?');
    params.push(filters.minReturn1Y);
  }
  if (filters.maxReturn1Y !== undefined) {
    where.push('f.return1YPct <= ?');
    params.push(filters.maxReturn1Y);
  }
  if (filters.maxExpenseRatio !== undefined) {
    where.push('f.expenseRatioPct <= ?');
    params.push(filters.maxExpenseRatio);
  }
  return { sql: where.join(' AND '), params };
}

async function listPublishedFunds(db, { filters, sortColumn, order, limit, offset }) {
  const { sql: whereSql, params } = buildListWhere(filters);
  const direction = order === 'desc' ? 'DESC' : 'ASC';
  // "(col IS NULL)" puts funds with missing values last in both directions; f.id keeps paging stable.
  const [rows] = await db.query(
    `SELECT ${LIST_COLUMNS}
       FROM funds f
      WHERE ${whereSql}
      ORDER BY (${sortColumn} IS NULL), ${sortColumn} ${direction}, f.id ASC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM funds f WHERE ${whereSql}`, params);
  return { rows, total: Number(total) };
}

async function getFilterOptions(db) {
  const group = async (column) => {
    const [rows] = await db.query(
      `SELECT ${column} AS value, COUNT(*) AS count
         FROM funds WHERE status = 'PUBLISHED' AND ${column} IS NOT NULL
        GROUP BY ${column} ORDER BY ${column}`,
    );
    return rows.map((r) => ({ value: r.value, count: Number(r.count) }));
  };
  const [[range]] = await db.query(
    `SELECT MIN(return1YPct) AS minReturn1Y, MAX(return1YPct) AS maxReturn1Y,
            MAX(expenseRatioPct) AS maxExpenseRatio
       FROM funds WHERE status = 'PUBLISHED'`,
  );
  return {
    categories: await group('category'),
    amcs: await group('amcName'),
    fundTypes: await group('fundType'),
    riskLevels: await group('riskLevel'),
    ranges: range,
  };
}

async function findFundById(db, id, { forUpdate = false } = {}) {
  const [rows] = await db.query(
    `SELECT ${FUND_COLUMNS} FROM funds f WHERE f.id = ?${forUpdate ? ' FOR UPDATE' : ''}`,
    [id],
  );
  return rows[0] || null;
}

async function findFundsByIds(db, ids) {
  const [rows] = await db.query(`SELECT ${FUND_COLUMNS} FROM funds f WHERE f.id IN (?)`, [ids]);
  return rows;
}

async function insertFund(db, data) {
  const cols = WRITABLE_FUND_FIELDS.filter((c) => data[c] !== undefined);
  const [result] = await db.query(
    `INSERT INTO funds (${cols.join(', ')}, status) VALUES (${cols.map(() => '?').join(', ')}, 'DRAFT')`,
    cols.map((c) => data[c]),
  );
  return result.insertId;
}

async function updateFund(db, id, data) {
  const cols = WRITABLE_FUND_FIELDS.filter((c) => data[c] !== undefined);
  await db.query(
    `UPDATE funds SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
    [...cols.map((c) => data[c]), id],
  );
}

async function updateFundStatus(db, id, status) {
  await db.query('UPDATE funds SET status = ? WHERE id = ?', [status, id]);
}

async function updateFundSummary(db, id, { latestNav, latestNavDate, return1YPct }) {
  await db.query(
    'UPDATE funds SET latestNav = ?, latestNavDate = ?, return1YPct = ? WHERE id = ?',
    [latestNav, latestNavDate, return1YPct, id],
  );
}

// ---------- NAV ----------

async function getNavSeries(db, fundId, { from, to } = {}) {
  const where = ['fundId = ?'];
  const params = [fundId];
  if (from) {
    where.push('navDate >= ?');
    params.push(from);
  }
  if (to) {
    where.push('navDate <= ?');
    params.push(to);
  }
  const [rows] = await db.query(
    `SELECT id, navDate, navValue, navAtCost, source, dataProvenance
       FROM navHistory WHERE ${where.join(' AND ')}
      ORDER BY navDate ASC`,
    params,
  );
  return rows;
}

async function getLatestNavRows(db, fundId, count = 2) {
  const [rows] = await db.query(
    'SELECT navDate, navValue, navAtCost, source FROM navHistory WHERE fundId = ? ORDER BY navDate DESC LIMIT ?',
    [fundId, count],
  );
  return rows;
}

async function countNav(db, fundId) {
  const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM navHistory WHERE fundId = ?', [fundId]);
  return Number(n);
}

/** Date of the last NAV on or before dateStr (used as the starting point of a range). */
async function findNavDateOnOrBefore(db, fundId, dateStr) {
  const [[row]] = await db.query('SELECT MAX(navDate) AS navDate FROM navHistory WHERE fundId = ? AND navDate <= ?', [fundId, dateStr]);
  return row.navDate || null;
}

async function findFirstNavDate(db, fundId) {
  const [[row]] = await db.query('SELECT MIN(navDate) AS firstNavDate FROM navHistory WHERE fundId = ?', [fundId]);
  return row.firstNavDate || null;
}

async function findExistingNavDates(db, fundId, dates) {
  if (!dates.length) return [];
  const [rows] = await db.query(
    'SELECT navDate FROM navHistory WHERE fundId = ? AND navDate IN (?) ORDER BY navDate',
    [fundId, dates],
  );
  return rows.map((r) => r.navDate);
}

async function insertNavRows(db, fundId, rows, { upsert = false, userId = null } = {}) {
  if (!rows.length) return { affectedRows: 0 };
  const values = rows.map((r) => [fundId, r.navDate, r.navValue, r.navAtCost ?? null, r.source ?? null, r.dataProvenance || 'SAMPLE', userId]);
  // VALUES() works on both MariaDB and MySQL 8 (MySQL 8.0.20+ shows a deprecation warning only).
  const upsertSql = upsert
    ? ' ON DUPLICATE KEY UPDATE navValue = VALUES(navValue), navAtCost = VALUES(navAtCost), source = VALUES(source), dataProvenance = VALUES(dataProvenance)'
    : '';
  const [result] = await db.query(
    `INSERT INTO navHistory (fundId, navDate, navValue, navAtCost, source, dataProvenance, createdBy) VALUES ?${upsertSql}`,
    [values],
  );
  return result;
}

async function findNavById(db, fundId, navId) {
  const [rows] = await db.query(
    'SELECT id, fundId, navDate, navValue, navAtCost, source, dataProvenance FROM navHistory WHERE id = ? AND fundId = ?',
    [navId, fundId],
  );
  return rows[0] || null;
}

async function updateNav(db, navId, { navValue, source }) {
  if (source === undefined) {
    await db.query('UPDATE navHistory SET navValue = ? WHERE id = ?', [navValue, navId]);
  } else {
    await db.query('UPDATE navHistory SET navValue = ?, source = ? WHERE id = ?', [navValue, source, navId]);
  }
}

async function deleteNav(db, navId) {
  await db.query('DELETE FROM navHistory WHERE id = ?', [navId]);
}

// ---------- documents ----------

const DOC_COLUMNS = `id, fundId, title, docType, publishedDate, storedFileName, originalFileName,
  mimeType, sizeBytes, dataProvenance, createdAt`;

async function listDocuments(db, fundId) {
  const [rows] = await db.query(
    `SELECT ${DOC_COLUMNS} FROM fundDocuments WHERE fundId = ?
      ORDER BY (publishedDate IS NULL), publishedDate DESC, id DESC`,
    [fundId],
  );
  return rows;
}

async function findDocument(db, fundId, docId) {
  const [rows] = await db.query(`SELECT ${DOC_COLUMNS} FROM fundDocuments WHERE id = ? AND fundId = ?`, [docId, fundId]);
  return rows[0] || null;
}

async function insertDocument(db, doc) {
  const [result] = await db.query(
    `INSERT INTO fundDocuments
       (fundId, title, docType, publishedDate, storedFileName, originalFileName, mimeType, sizeBytes, dataProvenance, uploadedBy)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [doc.fundId, doc.title, doc.docType, doc.publishedDate ?? null, doc.storedFileName, doc.originalFileName,
      doc.mimeType, doc.sizeBytes, doc.dataProvenance || 'SAMPLE', doc.uploadedBy ?? null],
  );
  return result.insertId;
}

async function deleteDocument(db, docId) {
  await db.query('DELETE FROM fundDocuments WHERE id = ?', [docId]);
}

// ---------- managing funds (fund managers and admins) ----------

async function listManageableFunds(db, { amcName = null, status = null, search = null }) {
  const where = [];
  const params = [];
  if (amcName) {
    where.push('f.amcName = ?');
    params.push(amcName);
  }
  if (status) {
    where.push('f.status = ?');
    params.push(status);
  }
  if (search) {
    const like = `%${escapeLike(search)}%`;
    where.push('(f.name LIKE ? OR f.tradingCode LIKE ? OR f.amcName LIKE ?)');
    params.push(like, like, like);
  }
  const [rows] = await db.query(
    `SELECT ${LIST_COLUMNS}, f.reviewRequestedAt, f.reviewNote, f.updatedAt,
            (SELECT COUNT(*) FROM navSubmissions s WHERE s.fundId = f.id AND s.status = 'PENDING') AS pendingNavCount
       FROM funds f ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY (f.status = 'DRAFT') DESC, f.amcName, f.name
      LIMIT 500`,
    params,
  );
  return rows;
}

async function setReviewRequest(db, id, { requestedAt, note }) {
  await db.query('UPDATE funds SET reviewRequestedAt = ?, reviewNote = ? WHERE id = ?', [requestedAt, note, id]);
}

async function listFundsWaitingForReview(db) {
  const [rows] = await db.query(
    `SELECT ${LIST_COLUMNS}, f.reviewRequestedAt, f.reviewNote,
            (SELECT COUNT(*) FROM navHistory n WHERE n.fundId = f.id) AS publishedNavCount,
            (SELECT COUNT(*) FROM navSubmissions s WHERE s.fundId = f.id AND s.status = 'PENDING') AS pendingNavCount
       FROM funds f
      WHERE f.status = 'DRAFT' AND f.reviewRequestedAt IS NOT NULL
      ORDER BY f.reviewRequestedAt`,
  );
  return rows;
}

// ---------- NAV submissions (four-eyes) ----------

const SUBMISSION_COLUMNS = `
  s.id, s.fundId, s.batchId, s.navDate, s.navValue, s.navAtCost, s.source, s.status,
  s.submittedBy, s.submittedAt, s.reviewedBy, s.reviewedAt, s.reviewNote,
  f.name AS fundName, f.tradingCode, f.amcName,
  su.fullName AS submittedByName, su.email AS submittedByEmail,
  ru.fullName AS reviewedByName,
  (SELECT n.navValue FROM navHistory n WHERE n.fundId = s.fundId AND n.navDate = s.navDate) AS currentNavValue`;

const SUBMISSION_FROM = `
  FROM navSubmissions s
  JOIN funds f ON f.id = s.fundId
  LEFT JOIN users su ON su.id = s.submittedBy
  LEFT JOIN users ru ON ru.id = s.reviewedBy`;

async function insertNavSubmissions(db, fundId, batchId, rows, userId) {
  const values = rows.map((r) => [fundId, batchId, r.navDate, r.navValue, r.navAtCost ?? null, r.source ?? null, userId]);
  await db.query('INSERT INTO navSubmissions (fundId, batchId, navDate, navValue, navAtCost, source, submittedBy) VALUES ?', [values]);
}

async function findPendingSubmissionDates(db, fundId, dates) {
  if (!dates.length) return [];
  const [rows] = await db.query(
    "SELECT navDate FROM navSubmissions WHERE fundId = ? AND status = 'PENDING' AND navDate IN (?) ORDER BY navDate",
    [fundId, dates],
  );
  return rows.map((r) => r.navDate);
}

async function listSubmissions(db, { status = null, fundId = null, amcName = null, limit = 200 }) {
  const where = [];
  const params = [];
  if (status) {
    where.push('s.status = ?');
    params.push(status);
  }
  if (fundId) {
    where.push('s.fundId = ?');
    params.push(fundId);
  }
  if (amcName) {
    where.push('f.amcName = ?');
    params.push(amcName);
  }
  const [rows] = await db.query(
    `SELECT ${SUBMISSION_COLUMNS} ${SUBMISSION_FROM} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY s.status = 'PENDING' DESC, s.submittedAt DESC, s.navDate DESC LIMIT ?`,
    [...params, limit],
  );
  return rows;
}

async function findSubmissionsForUpdate(db, ids) {
  const [rows] = await db.query(`SELECT * FROM navSubmissions WHERE id IN (?) FOR UPDATE`, [ids]);
  return rows;
}

async function markSubmissions(db, ids, { status, reviewedBy, note }) {
  await db.query('UPDATE navSubmissions SET status = ?, reviewedBy = ?, reviewedAt = UTC_TIMESTAMP(), reviewNote = ? WHERE id IN (?)', [
    status,
    reviewedBy,
    note,
    ids,
  ]);
}

async function countPendingReviews(db) {
  const [[row]] = await db.query(
    `SELECT (SELECT COUNT(*) FROM navSubmissions WHERE status = 'PENDING') AS pendingNav,
            (SELECT COUNT(*) FROM funds WHERE status = 'DRAFT' AND reviewRequestedAt IS NOT NULL) AS fundsWaiting`,
  );
  return { pendingNav: Number(row.pendingNav), fundsWaiting: Number(row.fundsWaiting) };
}

// ---------- dividends ----------

async function listDividends(db, fundId) {
  const [rows] = await db.query('SELECT * FROM fundDividends WHERE fundId = ? ORDER BY financialYear DESC', [fundId]);
  return rows;
}

async function insertDividend(db, fundId, d) {
  const [res] = await db.query(
    `INSERT INTO fundDividends (fundId, financialYear, ratePct, kind, recordDate, note, source, sourceUrl, dataProvenance, createdBy)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [fundId, d.financialYear, d.ratePct, d.kind, d.recordDate, d.note, d.source, d.sourceUrl, d.dataProvenance, d.createdBy],
  );
  return res.insertId;
}

async function findDividend(db, fundId, id) {
  const [rows] = await db.query('SELECT * FROM fundDividends WHERE fundId = ? AND id = ?', [fundId, id]);
  return rows[0] || null;
}

async function deleteDividend(db, id) {
  await db.query('DELETE FROM fundDividends WHERE id = ?', [id]);
}

// ---------- asset management companies ----------

async function listAmcs(db, name = null) {
  const [rows] = await db.query(
    `SELECT a.*, p.fullName, p.website, p.sourceNote
       FROM (SELECT amcName, COUNT(*) AS fundCount, SUM(aumBdt) AS totalNetAssetsBdt,
                    SUM(aumBdt IS NOT NULL) AS fundsWithNetAssets, MAX(latestNavDate) AS latestNavDate,
                    GROUP_CONCAT(DISTINCT category ORDER BY category SEPARATOR '|') AS categories,
                    SUM(fundType = 'OPEN_END') AS openEndCount, SUM(fundType = 'CLOSED_END') AS closedEndCount
               FROM funds WHERE status = 'PUBLISHED' ${name ? 'AND amcName = ?' : ''}
              GROUP BY amcName) a
       LEFT JOIN amcProfiles p ON p.name = a.amcName
      ORDER BY a.amcName`,
    name ? [name] : [],
  );
  return rows;
}

async function listPublishedFundsOfAmc(db, amcName) {
  const [rows] = await db.query(`SELECT ${LIST_COLUMNS} FROM funds f WHERE f.status = 'PUBLISHED' AND f.amcName = ? ORDER BY f.name`, [amcName]);
  return rows;
}

module.exports = {
  LIST_COLUMNS,
  listManageableFunds,
  setReviewRequest,
  listFundsWaitingForReview,
  insertNavSubmissions,
  findPendingSubmissionDates,
  listSubmissions,
  findSubmissionsForUpdate,
  markSubmissions,
  countPendingReviews,
  listDividends,
  insertDividend,
  findDividend,
  deleteDividend,
  listAmcs,
  listPublishedFundsOfAmc,
  SORT_COLUMNS,
  listPublishedFunds,
  getFilterOptions,
  findFundById,
  findFundsByIds,
  insertFund,
  updateFund,
  updateFundStatus,
  updateFundSummary,
  getNavSeries,
  getLatestNavRows,
  countNav,
  findNavDateOnOrBefore,
  findFirstNavDate,
  findExistingNavDates,
  insertNavRows,
  findNavById,
  updateNav,
  deleteNav,
  listDocuments,
  findDocument,
  insertDocument,
  deleteDocument,
};
