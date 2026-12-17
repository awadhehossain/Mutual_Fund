const { escapeLike } = require('../../utils/http');

// Progress is always summed from VALID contributions; there is no stored running total.
const CAMPAIGN_COLUMNS = `
  k.id, k.organizerId, k.title, k.categoryCode, cat.name AS categoryName, k.summary, k.description, k.useOfFunds,
  k.returnModel, k.riskDisclosure, k.district, k.targetAmountBdt, k.startDate, k.endDate, k.status, k.reviewComment,
  k.finalMilestoneAt, k.finalMilestoneNote, k.dataProvenance, k.submittedAt, k.openedAt, k.closedAt, k.createdAt, k.updatedAt,
  op.organizationName, u.fullName AS organizerName,
  (SELECT COALESCE(SUM(c.amountBdt), 0) FROM contributions c WHERE c.campaignId = k.id AND c.status = 'VALID') AS raisedBdt,
  (SELECT COUNT(DISTINCT c.investorId) FROM contributions c WHERE c.campaignId = k.id AND c.status = 'VALID') AS contributorCount,
  (SELECT COUNT(*) FROM campaignDocuments d WHERE d.campaignId = k.id) AS documentCount`;

const CAMPAIGN_FROM = `
  FROM campaigns k
  LEFT JOIN campaignCategories cat ON cat.code = k.categoryCode
  LEFT JOIN organizerProfiles op ON op.userId = k.organizerId
  LEFT JOIN users u ON u.id = k.organizerId`;

const SORTS = {
  closing: 'k.endDate IS NULL, k.endDate ASC, k.id',
  newest: 'COALESCE(k.openedAt, k.createdAt) DESC, k.id DESC',
  progress: 'raisedBdt / k.targetAmountBdt DESC, k.id',
  updated: 'k.updatedAt DESC, k.id DESC',
};

async function list(db, { statuses, organizerId = null, category = null, search = null, sort = 'closing', page = 1, limit = 12 }) {
  const where = ['k.status IN (?)'];
  const params = [statuses];
  if (organizerId) {
    where.push('k.organizerId = ?');
    params.push(organizerId);
  }
  if (category) {
    where.push('k.categoryCode = ?');
    params.push(category);
  }
  if (search) {
    const like = `%${escapeLike(search)}%`;
    where.push('(k.title LIKE ? OR k.summary LIKE ? OR k.district LIKE ? OR op.organizationName LIKE ?)');
    params.push(like, like, like, like);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${CAMPAIGN_FROM} ${whereSql}`, params);
  const [rows] = await db.query(`SELECT ${CAMPAIGN_COLUMNS} ${CAMPAIGN_FROM} ${whereSql} ORDER BY ${SORTS[sort] || SORTS.closing} LIMIT ? OFFSET ?`, [
    ...params,
    limit,
    (page - 1) * limit,
  ]);
  return { total, rows };
}

async function findById(db, id, { forUpdate = false } = {}) {
  if (forUpdate) {
    // Lock the campaign row itself (the joins would lock other tables' rows too).
    await db.query('SELECT id FROM campaigns WHERE id = ? FOR UPDATE', [id]);
  }
  const [rows] = await db.query(`SELECT ${CAMPAIGN_COLUMNS} ${CAMPAIGN_FROM} WHERE k.id = ?`, [id]);
  return rows[0] || null;
}

const WRITABLE = ['title', 'categoryCode', 'summary', 'description', 'useOfFunds', 'returnModel', 'riskDisclosure', 'district', 'targetAmountBdt', 'startDate', 'endDate'];

async function insert(db, organizerId, body) {
  const cols = WRITABLE.filter((k) => body[k] !== undefined);
  const [res] = await db.query(
    `INSERT INTO campaigns (organizerId, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`,
    [organizerId, ...cols.map((k) => body[k])],
  );
  return res.insertId;
}

async function update(db, id, body) {
  const cols = WRITABLE.filter((k) => body[k] !== undefined);
  if (!cols.length) return;
  await db.query(`UPDATE campaigns SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...cols.map((k) => body[k]), id]);
}

async function setStatus(db, id, status, extra = {}) {
  const sets = ['status = ?'];
  const params = [status];
  for (const [k, v] of Object.entries(extra)) {
    sets.push(`${k} = ?`);
    params.push(v);
  }
  await db.query(`UPDATE campaigns SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
}

async function insertHistory(db, { campaignId, fromStatus, toStatus, actorId, actorKind, comment }) {
  await db.query('INSERT INTO campaignStatusHistory (campaignId, fromStatus, toStatus, actorId, actorKind, comment) VALUES (?, ?, ?, ?, ?, ?)', [
    campaignId,
    fromStatus,
    toStatus,
    actorId,
    actorKind,
    comment,
  ]);
}

async function listHistory(db, campaignId) {
  const [rows] = await db.query(
    `SELECT h.fromStatus, h.toStatus, h.actorKind, h.comment, h.createdAt, u.fullName AS actorName
       FROM campaignStatusHistory h LEFT JOIN users u ON u.id = h.actorId
      WHERE h.campaignId = ? ORDER BY h.createdAt, h.id`,
    [campaignId],
  );
  return rows;
}

// ---------- documents ----------

async function insertDocument(db, d) {
  const [res] = await db.query(
    `INSERT INTO campaignDocuments (campaignId, title, docType, storedFileName, originalFileName, mimeType, sizeBytes, uploadedBy)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [d.campaignId, d.title, d.docType, d.storedFileName, d.originalFileName, d.mimeType, d.sizeBytes, d.uploadedBy],
  );
  return res.insertId;
}

async function listDocuments(db, campaignId) {
  const [rows] = await db.query('SELECT * FROM campaignDocuments WHERE campaignId = ? ORDER BY createdAt DESC, id DESC', [campaignId]);
  return rows;
}

async function findDocument(db, campaignId, docId) {
  const [rows] = await db.query('SELECT * FROM campaignDocuments WHERE campaignId = ? AND id = ?', [campaignId, docId]);
  return rows[0] || null;
}

async function deleteDocument(db, docId) {
  await db.query('DELETE FROM campaignDocuments WHERE id = ?', [docId]);
}

// ---------- updates ----------

async function insertUpdate(db, { campaignId, authorId, title, body }) {
  const [res] = await db.query('INSERT INTO campaignUpdates (campaignId, authorId, title, body) VALUES (?, ?, ?, ?)', [campaignId, authorId, title, body]);
  return res.insertId;
}

async function listUpdates(db, campaignId) {
  const [rows] = await db.query('SELECT id, title, body, createdAt FROM campaignUpdates WHERE campaignId = ? ORDER BY createdAt DESC, id DESC', [campaignId]);
  return rows;
}

// ---------- contributions ----------

// Locking reads (LOCK IN SHARE MODE) always see the latest committed rows, not the transaction's snapshot.
async function raisedOf(db, campaignId) {
  const [[row]] = await db.query(
    "SELECT COALESCE(SUM(amountBdt), 0) AS raised FROM contributions WHERE campaignId = ? AND status = 'VALID' LOCK IN SHARE MODE",
    [campaignId],
  );
  return row.raised;
}

async function investorTotal(db, campaignId, investorId) {
  const [[row]] = await db.query(
    "SELECT COALESCE(SUM(amountBdt), 0) AS total FROM contributions WHERE campaignId = ? AND investorId = ? AND status = 'VALID' LOCK IN SHARE MODE",
    [campaignId, investorId],
  );
  return row.total;
}

async function findByIdempotencyKey(db, investorId, key) {
  const [rows] = await db.query('SELECT * FROM contributions WHERE investorId = ? AND idempotencyKey = ? LOCK IN SHARE MODE', [investorId, key]);
  return rows[0] || null;
}

async function insertContribution(db, { campaignId, investorId, amountBdt, idempotencyKey, dataProvenance = 'SIMULATED' }) {
  const [res] = await db.query(
    'INSERT INTO contributions (campaignId, investorId, amountBdt, idempotencyKey, dataProvenance) VALUES (?, ?, ?, ?, ?)',
    [campaignId, investorId, amountBdt, idempotencyKey, dataProvenance],
  );
  return res.insertId;
}

async function findContribution(db, id) {
  const [rows] = await db.query('SELECT * FROM contributions WHERE id = ?', [id]);
  return rows[0] || null;
}

async function reverseContributions(db, campaignId) {
  const [res] = await db.query("UPDATE contributions SET status = 'REVERSED' WHERE campaignId = ? AND status = 'VALID'", [campaignId]);
  return res.affectedRows;
}

async function contributionSummary(db, campaignId) {
  const [[row]] = await db.query(
    `SELECT COUNT(*) AS contributions, COUNT(DISTINCT investorId) AS contributors,
            COALESCE(SUM(amountBdt), 0) AS totalBdt, COALESCE(AVG(amountBdt), 0) AS averageBdt
       FROM contributions WHERE campaignId = ? AND status = 'VALID'`,
    [campaignId],
  );
  return row;
}

async function listMyContributions(db, investorId) {
  const [rows] = await db.query(
    `SELECT c.id, c.campaignId, c.amountBdt, c.status, c.dataProvenance, c.createdAt,
            k.title AS campaignTitle, k.status AS campaignStatus, k.endDate, k.targetAmountBdt,
            (SELECT COALESCE(SUM(x.amountBdt), 0) FROM contributions x WHERE x.campaignId = k.id AND x.status = 'VALID') AS raisedBdt
       FROM contributions c JOIN campaigns k ON k.id = c.campaignId
      WHERE c.investorId = ? ORDER BY c.createdAt DESC, c.id DESC`,
    [investorId],
  );
  return rows;
}

async function listCategories(db) {
  const [rows] = await db.query(
    `SELECT cat.code, cat.name,
            (SELECT COUNT(*) FROM campaigns k WHERE k.categoryCode = cat.code AND k.status = 'OPEN') AS openCount
       FROM campaignCategories cat ORDER BY cat.sortOrder`,
  );
  return rows;
}

/** For the scheduled job. */
async function findDue(db, today) {
  const [toOpen] = await db.query("SELECT id FROM campaigns WHERE status = 'APPROVED' AND startDate IS NOT NULL AND startDate <= ? AND endDate >= ?", [
    today,
    today,
  ]);
  const [toClose] = await db.query("SELECT id FROM campaigns WHERE status = 'OPEN' AND endDate < ?", [today]);
  return { toOpen: toOpen.map((r) => r.id), toClose: toClose.map((r) => r.id) };
}

async function countByStatus(db) {
  const [rows] = await db.query('SELECT status, COUNT(*) AS count FROM campaigns GROUP BY status');
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.count)]));
}

// ---------- organizer profile ----------

async function findOrganizerProfile(db, userId) {
  const [rows] = await db.query('SELECT * FROM organizerProfiles WHERE userId = ?', [userId]);
  return rows[0] || null;
}

async function upsertOrganizerProfile(db, userId, p) {
  await db.query(
    `INSERT INTO organizerProfiles (userId, organizationName, about, website, district) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE organizationName = VALUES(organizationName), about = VALUES(about), website = VALUES(website), district = VALUES(district)`,
    [userId, p.organizationName, p.about, p.website, p.district],
  );
}

module.exports = {
  list,
  findById,
  insert,
  update,
  setStatus,
  insertHistory,
  listHistory,
  insertDocument,
  listDocuments,
  findDocument,
  deleteDocument,
  insertUpdate,
  listUpdates,
  raisedOf,
  investorTotal,
  findByIdempotencyKey,
  insertContribution,
  findContribution,
  reverseContributions,
  contributionSummary,
  listMyContributions,
  listCategories,
  findDue,
  countByStatus,
  findOrganizerProfile,
  upsertOrganizerProfile,
};
