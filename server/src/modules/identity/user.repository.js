// All SQL for users, roles and tokens.

const USER_COLUMNS = `
  u.id, u.email, u.passwordHash, u.fullName, u.phone, u.status, u.failedLoginCount, u.lockedUntil,
  u.lastLoginAt, u.passwordChangedAt, u.preferredLanguage, u.createdAt,
  (SELECT GROUP_CONCAT(ur.roleCode ORDER BY ur.roleCode) FROM userRoles ur WHERE ur.userId = u.id) AS roleList,
  (SELECT fm.amcName FROM fundManagerProfiles fm WHERE fm.userId = u.id) AS amcName`;

function mapUser(row) {
  if (!row) return null;
  const { roleList, ...rest } = row;
  return { ...rest, roles: roleList ? roleList.split(',') : [] };
}

async function findById(db, id) {
  const [rows] = await db.query(`SELECT ${USER_COLUMNS} FROM users u WHERE u.id = ?`, [id]);
  return mapUser(rows[0]);
}

async function findByEmail(db, email) {
  const [rows] = await db.query(`SELECT ${USER_COLUMNS} FROM users u WHERE u.email = ?`, [email]);
  return mapUser(rows[0]);
}

/** Locks the user row for the rest of the transaction (used when counting failed sign-ins). */
async function lockById(db, id) {
  const [rows] = await db.query('SELECT id, failedLoginCount, lockedUntil FROM users WHERE id = ? FOR UPDATE', [id]);
  return rows[0] || null;
}

async function insertUser(db, { email, passwordHash, fullName, phone }) {
  // passwordChangedAt comes from the app clock, the same clock that stamps tokens (iatMs).
  const [res] = await db.query('INSERT INTO users (email, passwordHash, fullName, phone, passwordChangedAt) VALUES (?, ?, ?, ?, ?)', [
    email,
    passwordHash,
    fullName,
    phone || null,
    new Date(),
  ]);
  return res.insertId;
}

async function addRole(db, userId, roleCode, grantedBy = null) {
  await db.query('INSERT IGNORE INTO userRoles (userId, roleCode, grantedBy) VALUES (?, ?, ?)', [userId, roleCode, grantedBy]);
}

async function removeRole(db, userId, roleCode) {
  await db.query('DELETE FROM userRoles WHERE userId = ? AND roleCode = ?', [userId, roleCode]);
}

async function setFundManagerAmc(db, userId, amcName) {
  if (amcName) {
    await db.query(
      'INSERT INTO fundManagerProfiles (userId, amcName) VALUES (?, ?) ON DUPLICATE KEY UPDATE amcName = VALUES(amcName)',
      [userId, amcName],
    );
  } else {
    await db.query('DELETE FROM fundManagerProfiles WHERE userId = ?', [userId]);
  }
}

async function recordFailedLogin(db, id, failedCount, lockedUntil) {
  await db.query('UPDATE users SET failedLoginCount = ?, lockedUntil = ? WHERE id = ?', [failedCount, lockedUntil, id]);
}

async function recordSuccessfulLogin(db, id) {
  await db.query('UPDATE users SET failedLoginCount = 0, lockedUntil = NULL, lastLoginAt = UTC_TIMESTAMP() WHERE id = ?', [id]);
}

async function updatePassword(db, id, passwordHash) {
  await db.query('UPDATE users SET passwordHash = ?, passwordChangedAt = ?, failedLoginCount = 0, lockedUntil = NULL WHERE id = ?', [
    passwordHash,
    new Date(),
    id,
  ]);
}

async function updateProfile(db, id, { fullName, phone, preferredLanguage }) {
  await db.query('UPDATE users SET fullName = ?, phone = ?, preferredLanguage = ? WHERE id = ?', [fullName, phone || null, preferredLanguage, id]);
}

async function setStatus(db, id, status) {
  await db.query('UPDATE users SET status = ? WHERE id = ?', [status, id]);
}

async function unlock(db, id) {
  await db.query('UPDATE users SET failedLoginCount = 0, lockedUntil = NULL WHERE id = ?', [id]);
}

// ---------- refresh tokens ----------

async function insertRefreshToken(db, { userId, familyId, tokenHash, expiresAt, userAgent, ip }) {
  const [res] = await db.query(
    'INSERT INTO refreshTokens (userId, familyId, tokenHash, expiresAt, userAgent, ip) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, familyId, tokenHash, expiresAt, userAgent ? userAgent.slice(0, 255) : null, ip],
  );
  return res.insertId;
}

async function findRefreshTokenForUpdate(db, tokenHash) {
  const [rows] = await db.query('SELECT * FROM refreshTokens WHERE tokenHash = ? FOR UPDATE', [tokenHash]);
  return rows[0] || null;
}

async function markRefreshTokenUsed(db, id, replacedById) {
  await db.query('UPDATE refreshTokens SET revokedAt = COALESCE(revokedAt, UTC_TIMESTAMP()), replacedById = ? WHERE id = ?', [replacedById, id]);
}

async function revokeRefreshFamily(db, familyId) {
  await db.query('UPDATE refreshTokens SET revokedAt = UTC_TIMESTAMP() WHERE familyId = ? AND revokedAt IS NULL', [familyId]);
}

/** Revokes every active refresh token of a user, except optionally one family (the current device). */
async function revokeAllRefreshTokens(db, userId, exceptFamilyId = null) {
  await db.query(
    'UPDATE refreshTokens SET revokedAt = UTC_TIMESTAMP() WHERE userId = ? AND revokedAt IS NULL AND (? IS NULL OR familyId <> ?)',
    [userId, exceptFamilyId, exceptFamilyId],
  );
}

// ---------- password reset tokens ----------

async function insertResetToken(db, { userId, tokenHash, expiresAt }) {
  await db.query('UPDATE passwordResetTokens SET usedAt = UTC_TIMESTAMP() WHERE userId = ? AND usedAt IS NULL', [userId]);
  await db.query('INSERT INTO passwordResetTokens (userId, tokenHash, expiresAt) VALUES (?, ?, ?)', [userId, tokenHash, expiresAt]);
}

async function findResetTokenForUpdate(db, tokenHash) {
  const [rows] = await db.query(
    `SELECT * FROM passwordResetTokens
      WHERE tokenHash = ? AND usedAt IS NULL AND expiresAt > UTC_TIMESTAMP() FOR UPDATE`,
    [tokenHash],
  );
  return rows[0] || null;
}

async function markResetTokenUsed(db, id) {
  await db.query('UPDATE passwordResetTokens SET usedAt = UTC_TIMESTAMP() WHERE id = ?', [id]);
}

module.exports = {
  findById,
  findByEmail,
  lockById,
  insertUser,
  addRole,
  removeRole,
  setFundManagerAmc,
  recordFailedLogin,
  recordSuccessfulLogin,
  updatePassword,
  updateProfile,
  setStatus,
  unlock,
  insertRefreshToken,
  findRefreshTokenForUpdate,
  markRefreshTokenUsed,
  revokeRefreshFamily,
  revokeAllRefreshTokens,
  insertResetToken,
  findResetTokenForUpdate,
  markResetTokenUsed,
};
