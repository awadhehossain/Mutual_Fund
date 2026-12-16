const env = require('../../config/env');
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { recordAudit } = require('../../shared/audit');
const { toIso, fromDb, startOfLocalDayUtc } = require('../../shared/time');
const users = require('../identity/user.repository');
const repo = require('./admin.repository');

const EXPORT_MAX_ROWS = 5000;

function toAdminUser(row) {
  const roles = row.roles || (row.roleList ? row.roleList.split(',') : []);
  const lockedUntil = fromDb(row.lockedUntil);
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    phone: row.phone,
    roles,
    amcName: row.amcName || null,
    status: row.status,
    lockedUntil: lockedUntil && lockedUntil > new Date() ? lockedUntil.toISOString() : null,
    lastLoginAt: toIso(row.lastLoginAt),
    createdAt: toIso(row.createdAt),
  };
}

async function listUsers(query) {
  const { total, rows } = await repo.listUsers(pool, query);
  return {
    data: rows.map(toAdminUser),
    meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

async function getUser(id) {
  const user = await users.findById(pool, id);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', `User ${id} was not found.`);
  return toAdminUser(user);
}

async function overview() {
  const [counts, amcs] = await Promise.all([repo.roleCounts(pool), repo.listAmcNames(pool)]);
  return { roleCounts: counts, amcNames: amcs };
}

/**
 * Replaces a user's roles. A FUND_MANAGER must be assigned to one AMC. An admin can't take
 * the ADMIN role away from themselves (so the platform always keeps at least one admin).
 */
async function setRoles(id, { roles, amcName }, actor, ip) {
  const wanted = [...new Set(roles)].sort();
  if (wanted.includes('FUND_MANAGER') && !amcName) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose the AMC this fund manager works for.', [
      { field: 'amcName', message: 'A fund manager must be assigned to an AMC.' },
    ]);
  }
  if (id === actor.id && !wanted.includes('ADMIN')) {
    throw new AppError(422, 'CANNOT_REMOVE_OWN_ADMIN', 'You cannot remove your own administrator role. Ask another administrator.');
  }
  return withTransaction(async (conn) => {
    const before = await users.findById(conn, id);
    if (!before) throw new AppError(404, 'USER_NOT_FOUND', `User ${id} was not found.`);
    const nextAmc = wanted.includes('FUND_MANAGER') ? amcName : null;
    const same = before.roles.join(',') === wanted.join(',') && (before.amcName || null) === nextAmc;
    if (same) throw new AppError(409, 'NO_CHANGE', 'These are already the user’s roles.');

    for (const role of before.roles) if (!wanted.includes(role)) await users.removeRole(conn, id, role);
    for (const role of wanted) if (!before.roles.includes(role)) await users.addRole(conn, id, role, actor.id);
    await users.setFundManagerAmc(conn, id, nextAmc);

    const after = await users.findById(conn, id);
    await recordAudit(conn, {
      actor,
      action: 'USER_ROLES_CHANGED',
      targetType: 'USER',
      targetId: id,
      ip,
      metadata: {
        email: before.email,
        before: { roles: before.roles, amcName: before.amcName || null },
        after: { roles: after.roles, amcName: after.amcName || null },
      },
    });
    return toAdminUser(after);
  });
}

async function setStatus(id, status, actor, ip) {
  if (id === actor.id && status === 'DISABLED') {
    throw new AppError(422, 'CANNOT_DISABLE_SELF', 'You cannot disable your own account.');
  }
  return withTransaction(async (conn) => {
    const before = await users.findById(conn, id);
    if (!before) throw new AppError(404, 'USER_NOT_FOUND', `User ${id} was not found.`);
    if (before.status === status) throw new AppError(409, 'NO_CHANGE', `The account is already ${status.toLowerCase()}.`);
    await users.setStatus(conn, id, status);
    if (status === 'DISABLED') await users.revokeAllRefreshTokens(conn, id); // signs them out everywhere
    await recordAudit(conn, {
      actor,
      action: status === 'DISABLED' ? 'USER_DISABLED' : 'USER_ENABLED',
      targetType: 'USER',
      targetId: id,
      ip,
      metadata: { email: before.email, before: { status: before.status }, after: { status } },
    });
    return toAdminUser(await users.findById(conn, id));
  });
}

async function unlockUser(id, actor, ip) {
  return withTransaction(async (conn) => {
    const before = await users.findById(conn, id);
    if (!before) throw new AppError(404, 'USER_NOT_FOUND', `User ${id} was not found.`);
    const lockedUntil = fromDb(before.lockedUntil);
    if (!(lockedUntil && lockedUntil > new Date()) && before.failedLoginCount === 0) {
      throw new AppError(409, 'NO_CHANGE', 'This account is not locked.');
    }
    await users.unlock(conn, id);
    await recordAudit(conn, { actor, action: 'USER_UNLOCKED', targetType: 'USER', targetId: id, ip, metadata: { email: before.email } });
    return toAdminUser(await users.findById(conn, id));
  });
}

// ---------- audit log ----------

function toAuditEntry(row) {
  let metadata = row.metadata;
  if (typeof metadata === 'string') {
    try {
      metadata = JSON.parse(metadata);
    } catch {
      /* keep as text */
    }
  }
  return {
    id: Number(row.id),
    occurredAt: toIso(row.occurredAt),
    actorId: row.actorId,
    actorEmail: row.actorEmail,
    actorRole: row.actorRole,
    action: row.action,
    targetType: row.targetType,
    targetId: row.targetId,
    outcome: row.outcome,
    ip: row.ip,
    metadata,
  };
}

/** Filter dates are calendar days in Bangladesh time; "to" includes the whole day. */
function auditFilters(q) {
  const nextDay = (ymd) => {
    const d = new Date(`${ymd}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  return {
    ...q,
    fromUtc: q.from ? startOfLocalDayUtc(q.from, env.appTimezone) : undefined,
    toUtc: q.to ? startOfLocalDayUtc(nextDay(q.to), env.appTimezone) : undefined,
  };
}

async function listAudit(q) {
  const [{ total, rows }, actions] = await Promise.all([repo.listAudit(pool, auditFilters(q), q), repo.auditActions(pool)]);
  return {
    data: rows.map(toAuditEntry),
    meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit), actions },
  };
}

/** A cell for CSV: quoted, and a leading = + - @ is neutralised so spreadsheets don't run it as a formula. */
function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

async function exportAuditCsv(q, actor, ip) {
  const rows = (await repo.exportAudit(pool, auditFilters(q), EXPORT_MAX_ROWS)).map(toAuditEntry);
  const header = ['occurredAt (UTC)', 'actorEmail', 'actorRole', 'action', 'targetType', 'targetId', 'outcome', 'ip', 'metadata'];
  const lines = [header.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push([r.occurredAt, r.actorEmail, r.actorRole, r.action, r.targetType, r.targetId, r.outcome, r.ip, r.metadata].map(csvCell).join(','));
  }
  const filters = Object.fromEntries(Object.entries(q).filter(([k, v]) => v !== undefined && !['page', 'limit'].includes(k)));
  await recordAudit(pool, { actor, action: 'AUDIT_LOG_EXPORTED', targetType: 'AUDIT_LOG', ip, metadata: { rows: rows.length, filters } });
  return { csv: `﻿${lines.join('\r\n')}\r\n`, rows: rows.length };
}

module.exports = { listUsers, getUser, overview, setRoles, setStatus, unlockUser, listAudit, exportAuditCsv };
