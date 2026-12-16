const { pool } = require('../config/db');

/**
 * Adds one row to the append-only audit log.
 * Pass the transaction connection when the audited change runs in a transaction, so the
 * change and its audit row are saved together or not at all.
 *
 * Never put passwords, tokens or whole documents in metadata.
 */
async function recordAudit(db, { actor, action, targetType = null, targetId = null, outcome = 'SUCCESS', metadata = null, ip = null }) {
  const conn = db || pool;
  await conn.query(
    `INSERT INTO auditLogs (actorId, actorEmail, actorRole, action, targetType, targetId, outcome, ip, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      actor ? actor.id : null,
      actor ? actor.email : null,
      actor && actor.roles ? actor.roles.join(',') : null,
      action,
      targetType,
      targetId === null || targetId === undefined ? null : String(targetId),
      outcome,
      ip,
      metadata ? JSON.stringify(metadata) : null,
    ],
  );
}

module.exports = { recordAudit };
