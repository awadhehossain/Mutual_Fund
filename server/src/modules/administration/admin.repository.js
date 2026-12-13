const { escapeLike } = require('../../utils/http');

const USER_LIST_COLUMNS = `
  u.id, u.email, u.fullName, u.phone, u.status, u.lockedUntil, u.lastLoginAt, u.createdAt,
  (SELECT GROUP_CONCAT(ur.roleCode ORDER BY ur.roleCode) FROM userRoles ur WHERE ur.userId = u.id) AS roleList,
  (SELECT fm.amcName FROM fundManagerProfiles fm WHERE fm.userId = u.id) AS amcName`;

async function listUsers(db, { search, role, status, page, limit }) {
  const where = [];
  const params = [];
  if (search) {
    const like = `%${escapeLike(search)}%`;
    where.push('(u.fullName LIKE ? OR u.email LIKE ?)');
    params.push(like, like);
  }
  if (role) {
    where.push('EXISTS (SELECT 1 FROM userRoles r WHERE r.userId = u.id AND r.roleCode = ?)');
    params.push(role);
  }
  if (status === 'LOCKED') where.push('u.lockedUntil > UTC_TIMESTAMP()');
  else if (status) {
    where.push('u.status = ?');
    params.push(status);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM users u ${whereSql}`, params);
  const [rows] = await db.query(
    `SELECT ${USER_LIST_COLUMNS} FROM users u ${whereSql} ORDER BY u.createdAt DESC, u.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  return { total, rows };
}

const ROLE_COUNTS_SQL = 'SELECT roleCode AS role, COUNT(*) AS count FROM userRoles GROUP BY roleCode';

async function roleCounts(db) {
  const [rows] = await db.query(ROLE_COUNTS_SQL);
  return rows;
}

async function listAmcNames(db) {
  const [rows] = await db.query(
    `SELECT amcName FROM funds
     UNION SELECT amcName FROM fundManagerProfiles
     ORDER BY amcName`,
  );
  return rows.map((r) => r.amcName);
}

function auditWhere({ action, actor, targetType, outcome, fromUtc, toUtc }) {
  const where = [];
  const params = [];
  if (action) {
    where.push('action = ?');
    params.push(action);
  }
  if (actor) {
    where.push('actorEmail LIKE ?');
    params.push(`%${escapeLike(actor)}%`);
  }
  if (targetType) {
    where.push('targetType = ?');
    params.push(targetType);
  }
  if (outcome) {
    where.push('outcome = ?');
    params.push(outcome);
  }
  if (fromUtc) {
    where.push('occurredAt >= ?');
    params.push(fromUtc);
  }
  if (toUtc) {
    where.push('occurredAt < ?');
    params.push(toUtc);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

async function listAudit(db, filters, { page, limit }) {
  const { sql, params } = auditWhere(filters);
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM auditLogs ${sql}`, params);
  const [rows] = await db.query(`SELECT * FROM auditLogs ${sql} ORDER BY occurredAt DESC, id DESC LIMIT ? OFFSET ?`, [
    ...params,
    limit,
    (page - 1) * limit,
  ]);
  return { total, rows };
}

async function exportAudit(db, filters, max) {
  const { sql, params } = auditWhere(filters);
  const [rows] = await db.query(`SELECT * FROM auditLogs ${sql} ORDER BY occurredAt DESC, id DESC LIMIT ?`, [...params, max]);
  return rows;
}

async function auditActions(db) {
  const [rows] = await db.query('SELECT DISTINCT action FROM auditLogs ORDER BY action');
  return rows.map((r) => r.action);
}

module.exports = { listUsers, roleCounts, listAmcNames, listAudit, exportAudit, auditActions };
