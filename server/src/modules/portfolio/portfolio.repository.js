// Data access for simulated requests, holdings and the transaction ledger.
const TABLE = { INVESTMENT: 'investmentRequests', WITHDRAWAL: 'withdrawalRequests' };

const REQUEST_COLUMNS = (kind) => `
  r.*, '${kind}' AS kind, f.name AS fundName, f.tradingCode, f.category, f.fundType, f.amcName, f.status AS fundStatus,
  f.minInvestmentBdt, u.fullName AS investorName, u.email AS investorEmail, rv.fullName AS reviewerName`;

const requestFrom = (kind) => `
  FROM ${TABLE[kind]} r
  JOIN funds f ON f.id = r.fundId
  JOIN users u ON u.id = r.userId
  LEFT JOIN users rv ON rv.id = r.reviewedBy`;

async function findRequest(db, kind, id, { forUpdate = false } = {}) {
  if (forUpdate) await db.query(`SELECT id FROM ${TABLE[kind]} WHERE id = ? FOR UPDATE`, [id]);
  const [rows] = await db.query(`SELECT ${REQUEST_COLUMNS(kind)} ${requestFrom(kind)} WHERE r.id = ?`, [id]);
  return rows[0] || null;
}

async function findRequestByKey(db, kind, userId, key) {
  const [rows] = await db.query(`SELECT ${REQUEST_COLUMNS(kind)} ${requestFrom(kind)} WHERE r.userId = ? AND r.idempotencyKey = ?`, [userId, key]);
  return rows[0] || null;
}

async function insertInvestmentRequest(db, r) {
  const [res] = await db.query(
    'INSERT INTO investmentRequests (userId, fundId, amountBdt, requestDate, idempotencyKey, dataProvenance, createdAt) VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))',
    [r.userId, r.fundId, r.amountBdt, r.requestDate, r.idempotencyKey, r.dataProvenance || 'SIMULATED', r.createdAt || null],
  );
  return res.insertId;
}

async function insertWithdrawalRequest(db, r) {
  const [res] = await db.query(
    'INSERT INTO withdrawalRequests (userId, fundId, units, requestDate, idempotencyKey, dataProvenance, createdAt) VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))',
    [r.userId, r.fundId, r.units, r.requestDate, r.idempotencyKey, r.dataProvenance || 'SIMULATED', r.createdAt || null],
  );
  return res.insertId;
}

async function updateRequest(db, kind, id, fields) {
  const keys = Object.keys(fields);
  await db.query(`UPDATE ${TABLE[kind]} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map((k) => fields[k]), id]);
}

/** Both kinds together, newest first. filters: userId, status, kind. */
async function listRequests(db, { userId = null, status = null, kind = null, limit = 100 }) {
  const parts = [];
  const params = [];
  for (const k of ['INVESTMENT', 'WITHDRAWAL']) {
    if (kind && kind !== k) continue;
    const where = [];
    if (userId) {
      where.push('r.userId = ?');
      params.push(userId);
    }
    if (status) {
      where.push('r.status = ?');
      params.push(status);
    }
    const amount = k === 'INVESTMENT' ? 'r.amountBdt' : 'r.amountBdt';
    const units = 'r.units';
    parts.push(`SELECT r.id, '${k}' AS kind, r.userId, r.fundId, ${amount} AS amountBdt, ${units} AS units, r.requestDate, r.status,
                       r.navValue, r.navDate, r.reviewNote, r.reviewedAt, r.cancelledAt, r.dataProvenance, r.createdAt,
                       f.name AS fundName, f.tradingCode, f.category, f.fundType, u.fullName AS investorName, u.email AS investorEmail,
                       rv.fullName AS reviewerName
                  ${requestFrom(k)} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`);
  }
  if (!parts.length) return [];
  const [rows] = await db.query(`${parts.join(' UNION ALL ')} ORDER BY createdAt DESC, id DESC LIMIT ?`, [...params, limit]);
  return rows;
}

async function countPending(db, userId = null) {
  const extra = userId ? ' AND userId = ?' : '';
  const p = userId ? [userId] : [];
  const [[i]] = await db.query(`SELECT COUNT(*) AS n, COALESCE(SUM(amountBdt), 0) AS amount FROM investmentRequests WHERE status = 'PENDING_REVIEW'${extra}`, p);
  const [[w]] = await db.query(`SELECT COUNT(*) AS n FROM withdrawalRequests WHERE status = 'PENDING_REVIEW'${extra}`, p);
  return { investment: Number(i.n), withdrawal: Number(w.n), pendingInvestmentBdt: i.amount };
}

/** Units already asked for in pending withdrawals of one fund (they can't be asked for twice). */
async function pendingWithdrawalUnits(db, userId, fundId) {
  const [[row]] = await db.query(
    "SELECT COALESCE(SUM(units), 0) AS units FROM withdrawalRequests WHERE userId = ? AND fundId = ? AND status = 'PENDING_REVIEW' LOCK IN SHARE MODE",
    [userId, fundId],
  );
  return row.units;
}

// ---------- NAV ----------

/** The latest published NAV on or before a date. */
async function navOnOrBefore(db, fundId, date) {
  const [rows] = await db.query('SELECT navDate, navValue FROM navHistory WHERE fundId = ? AND navDate <= ? ORDER BY navDate DESC LIMIT 1', [fundId, date]);
  return rows[0] || null;
}

async function latestNav(db, fundId) {
  const [rows] = await db.query('SELECT navDate, navValue FROM navHistory WHERE fundId = ? ORDER BY navDate DESC LIMIT 1', [fundId]);
  return rows[0] || null;
}

async function navSeries(db, fundIds, from) {
  if (!fundIds.length) return [];
  const [rows] = await db.query('SELECT fundId, navDate, navValue FROM navHistory WHERE fundId IN (?) AND navDate >= ? ORDER BY navDate', [fundIds, from]);
  return rows;
}

async function findFund(db, id) {
  const [rows] = await db.query('SELECT id, name, tradingCode, category, fundType, amcName, status, minInvestmentBdt, dataProvenance FROM funds WHERE id = ?', [id]);
  return rows[0] || null;
}

// ---------- holdings and ledger ----------

async function findHolding(db, userId, fundId, { forUpdate = false } = {}) {
  const [rows] = await db.query(`SELECT * FROM fundHoldings WHERE userId = ? AND fundId = ?${forUpdate ? ' FOR UPDATE' : ''}`, [userId, fundId]);
  return rows[0] || null;
}

async function upsertHolding(db, { userId, fundId, units, costBdt, dataProvenance }) {
  await db.query(
    `INSERT INTO fundHoldings (userId, fundId, units, costBdt, dataProvenance) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE units = VALUES(units), costBdt = VALUES(costBdt)`,
    [userId, fundId, units, costBdt, dataProvenance],
  );
}

async function insertEvent(db, e) {
  const [res] = await db.query(
    `INSERT INTO transactionEvents (userId, fundId, kind, investmentRequestId, withdrawalRequestId, units, amountBdt, navValue, navDate,
                                    effectiveDate, costChangeBdt, realizedGainBdt, unitsAfter, costAfterBdt, dataProvenance)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [e.userId, e.fundId, e.kind, e.investmentRequestId || null, e.withdrawalRequestId || null, e.units, e.amountBdt, e.navValue, e.navDate,
      e.effectiveDate, e.costChangeBdt, e.realizedGainBdt ?? null, e.unitsAfter, e.costAfterBdt, e.dataProvenance || 'SIMULATED'],
  );
  return res.insertId;
}

async function listHoldings(db, userId) {
  const [rows] = await db.query(
    `SELECT h.fundId, h.units, h.costBdt, h.dataProvenance, h.updatedAt, f.name AS fundName, f.tradingCode, f.category, f.fundType, f.amcName, f.status AS fundStatus,
            (SELECT n.navValue FROM navHistory n WHERE n.fundId = h.fundId ORDER BY n.navDate DESC LIMIT 1) AS latestNav,
            (SELECT n.navDate FROM navHistory n WHERE n.fundId = h.fundId ORDER BY n.navDate DESC LIMIT 1) AS latestNavDate
       FROM fundHoldings h JOIN funds f ON f.id = h.fundId
      WHERE h.userId = ? AND h.units > 0
      ORDER BY f.name`,
    [userId],
  );
  return rows;
}

async function listEvents(db, userId) {
  const [rows] = await db.query(
    `SELECT e.*, f.name AS fundName, f.tradingCode FROM transactionEvents e JOIN funds f ON f.id = e.fundId
      WHERE e.userId = ? ORDER BY e.effectiveDate, e.id`,
    [userId],
  );
  return rows;
}

async function realizedGain(db, userId) {
  const [[row]] = await db.query('SELECT COALESCE(SUM(realizedGainBdt), 0) AS g FROM transactionEvents WHERE userId = ?', [userId]);
  return row.g;
}

/** Crowdfunding participation, per campaign. Only the investor's own contributions. */
async function listParticipation(db, userId) {
  const [rows] = await db.query(
    `SELECT k.id AS campaignId, k.title, k.status, k.endDate, k.targetAmountBdt, k.dataProvenance AS campaignProvenance, cat.name AS categoryName,
            SUM(CASE WHEN c.status = 'VALID' THEN c.amountBdt ELSE 0 END) AS contributedBdt,
            SUM(CASE WHEN c.status = 'REVERSED' THEN c.amountBdt ELSE 0 END) AS reversedBdt,
            SUM(c.status = 'VALID') AS contributions,
            MIN(c.createdAt) AS firstAt, MAX(c.createdAt) AS lastAt,
            (SELECT COALESCE(SUM(x.amountBdt), 0) FROM contributions x WHERE x.campaignId = k.id AND x.status = 'VALID') AS raisedBdt
       FROM contributions c
       JOIN campaigns k ON k.id = c.campaignId
       LEFT JOIN campaignCategories cat ON cat.code = k.categoryCode
      WHERE c.investorId = ?
      GROUP BY k.id, k.title, k.status, k.endDate, k.targetAmountBdt, k.dataProvenance, cat.name
      ORDER BY lastAt DESC`,
    [userId],
  );
  return rows;
}

module.exports = {
  TABLE,
  findRequest,
  findRequestByKey,
  insertInvestmentRequest,
  insertWithdrawalRequest,
  updateRequest,
  listRequests,
  countPending,
  pendingWithdrawalUnits,
  navOnOrBefore,
  latestNav,
  navSeries,
  findFund,
  findHolding,
  upsertHolding,
  insertEvent,
  listHoldings,
  listEvents,
  realizedGain,
  listParticipation,
};
