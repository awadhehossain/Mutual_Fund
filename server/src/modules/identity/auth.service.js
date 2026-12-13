const crypto = require('crypto');
const env = require('../../config/env');
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { recordAudit } = require('../../shared/audit');
const { sendMail } = require('../../shared/mailer');
const { fromDb, toIso } = require('../../shared/time');
const repo = require('./user.repository');
const { hashPassword, verifyPassword, passwordProblems, DUMMY_HASH } = require('./password');
const { signAccessToken, newRandomToken, sha256 } = require('./tokens');

// A refresh token used a second time within this many seconds is treated as two browser tabs
// refreshing at once, not as theft.
const REFRESH_GRACE_SECONDS = 15;

const invalidCredentials = () => new AppError(401, 'INVALID_CREDENTIALS', 'The email or password is not correct.');

function toPublicUser(u) {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone,
    roles: u.roles,
    amcName: u.amcName || null,
    preferredLanguage: u.preferredLanguage,
    createdAt: toIso(u.createdAt),
    lastLoginAt: toIso(u.lastLoginAt),
  };
}

/** Creates a refresh token row (in `familyId`, or a new family) and a matching access token. */
async function issueSession(db, user, ctx, familyId = crypto.randomUUID()) {
  const refreshToken = newRandomToken();
  const refreshExpiresAt = new Date(Date.now() + env.auth.refreshTokenDays * 864e5);
  const refreshId = await repo.insertRefreshToken(db, {
    userId: user.id,
    familyId,
    tokenHash: sha256(refreshToken),
    expiresAt: refreshExpiresAt,
    userAgent: ctx.userAgent,
    ip: ctx.ip,
  });
  return {
    refreshId,
    refreshToken,
    refreshExpiresAt,
    session: { accessToken: signAccessToken(user), expiresIn: env.auth.accessTokenMinutes * 60, user: toPublicUser(user) },
  };
}

function assertPassword(plain, user, field = 'password') {
  const problems = passwordProblems(plain, user);
  if (problems.length) throw new AppError(400, 'WEAK_PASSWORD', 'Choose a stronger password.', problems.map((message) => ({ field, message })));
}

async function register(body, ctx) {
  assertPassword(body.password, body);
  const passwordHash = await hashPassword(body.password);
  try {
    return await withTransaction(async (conn) => {
      const id = await repo.insertUser(conn, { ...body, passwordHash });
      await repo.addRole(conn, id, 'INVESTOR'); // everyone starts as an investor; an admin grants other roles
      const user = await repo.findById(conn, id);
      return issueSession(conn, user, ctx);
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.', [
        { field: 'email', message: 'This email already has an account. Sign in instead.' },
      ]);
    }
    throw err;
  }
}

async function login({ email, password }, ctx) {
  const user = await repo.findByEmail(pool, email);
  if (!user) {
    await verifyPassword(password, DUMMY_HASH); // same delay as a real check
    throw invalidCredentials();
  }

  const lockedUntil = fromDb(user.lockedUntil);
  if (lockedUntil && lockedUntil > new Date()) {
    const minutes = Math.ceil((lockedUntil - Date.now()) / 60000);
    throw new AppError(429, 'ACCOUNT_LOCKED', `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}, or reset your password.`);
  }

  if (!(await verifyPassword(password, user.passwordHash))) {
    const justLocked = await withTransaction(async (conn) => {
      const row = await repo.lockById(conn, user.id); // re-read under a row lock so parallel attempts all count
      const failed = row.failedLoginCount + 1;
      if (failed >= env.auth.maxFailedLogins) {
        await repo.recordFailedLogin(conn, user.id, 0, new Date(Date.now() + env.auth.lockMinutes * 60000));
        await recordAudit(conn, {
          actor: null,
          action: 'LOGIN_LOCKED',
          targetType: 'USER',
          targetId: user.id,
          outcome: 'DENIED',
          ip: ctx.ip,
          metadata: { email: user.email, failedAttempts: failed, lockMinutes: env.auth.lockMinutes },
        });
        return true;
      }
      await repo.recordFailedLogin(conn, user.id, failed, null);
      return false;
    });
    if (justLocked) {
      throw new AppError(429, 'ACCOUNT_LOCKED', `Too many failed sign-in attempts. Your account is locked for ${env.auth.lockMinutes} minutes.`);
    }
    throw invalidCredentials();
  }

  if (user.status !== 'ACTIVE') {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been disabled. Contact the FundBridge administrator.');
  }

  await repo.recordSuccessfulLogin(pool, user.id);
  const fresh = await repo.findById(pool, user.id);
  return issueSession(pool, fresh, ctx);
}

async function refresh(rawToken, ctx) {
  if (!rawToken) throw new AppError(401, 'NO_SESSION', 'You are not signed in.');
  // The transaction returns the error instead of throwing it, so that revoking a stolen chain
  // (and its audit row) is committed before the 401 goes back.
  const outcome = await withTransaction(async (conn) => {
    const row = await repo.findRefreshTokenForUpdate(conn, sha256(rawToken));
    if (!row) return { error: new AppError(401, 'NO_SESSION', 'Your session is no longer valid. Please sign in.') };

    if (row.revokedAt) {
      const revokedSecondsAgo = (Date.now() - fromDb(row.revokedAt).getTime()) / 1000;
      let concurrent = false;
      if (row.replacedById && revokedSecondsAgo <= REFRESH_GRACE_SECONDS) {
        const [[next]] = await conn.query('SELECT revokedAt FROM refreshTokens WHERE id = ?', [row.replacedById]);
        concurrent = Boolean(next && !next.revokedAt);
      }
      if (!concurrent) {
        // An old token came back: someone may have copied it. End every session in this chain.
        await repo.revokeRefreshFamily(conn, row.familyId);
        if (row.replacedById) {
          const owner = await repo.findById(conn, row.userId);
          await recordAudit(conn, {
            actor: owner,
            action: 'REFRESH_TOKEN_REUSED',
            targetType: 'USER',
            targetId: row.userId,
            outcome: 'DENIED',
            ip: ctx.ip,
            metadata: { familyId: row.familyId },
          });
        }
        return { error: new AppError(401, 'SESSION_REVOKED', 'For your safety this session was ended. Please sign in again.') };
      }
    }
    if (fromDb(row.expiresAt) <= new Date()) return { error: new AppError(401, 'SESSION_EXPIRED', 'Your session expired. Please sign in again.') };

    const user = await repo.findById(conn, row.userId);
    if (!user || user.status !== 'ACTIVE') {
      await repo.revokeRefreshFamily(conn, row.familyId);
      return { error: new AppError(401, 'NO_SESSION', 'This account can no longer sign in.') };
    }
    const issued = await issueSession(conn, user, ctx, row.familyId);
    if (!row.revokedAt) await repo.markRefreshTokenUsed(conn, row.id, issued.refreshId);
    return { issued };
  });
  if (outcome.error) throw outcome.error;
  return outcome.issued;
}

async function logout(rawToken) {
  if (!rawToken) return;
  const [rows] = await pool.query('SELECT familyId FROM refreshTokens WHERE tokenHash = ?', [sha256(rawToken)]);
  if (rows[0]) await repo.revokeRefreshFamily(pool, rows[0].familyId);
}

async function familyOf(rawToken) {
  if (!rawToken) return null;
  const [rows] = await pool.query('SELECT familyId FROM refreshTokens WHERE tokenHash = ?', [sha256(rawToken)]);
  return rows[0] ? rows[0].familyId : null;
}

const RESET_SENT = 'If an account exists for that email, we have sent a link to reset the password. The link works for 30 minutes.';

async function forgotPassword({ email }, ctx) {
  const user = await repo.findByEmail(pool, email);
  if (user && user.status === 'ACTIVE') {
    const token = newRandomToken();
    await repo.insertResetToken(pool, {
      userId: user.id,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + env.auth.resetTokenMinutes * 60000),
    });
    await recordAudit(pool, { actor: null, action: 'PASSWORD_RESET_REQUESTED', targetType: 'USER', targetId: user.id, ip: ctx.ip });
    const link = `${env.appUrl}/reset-password?token=${token}`;
    // Not awaited, so the response takes the same time whether or not the email has an account.
    sendMail({
      to: user.email,
      subject: 'Reset your FundBridge password',
      text: `Hello ${user.fullName},\n\nSomeone asked to reset the password for your FundBridge account. To choose a new password, open this link within ${env.auth.resetTokenMinutes} minutes:\n\n${link}\n\nIf you didn't ask for this, you can ignore this email; your password stays the same.\n\nFundBridge (academic prototype)`,
    }).catch((err) => console.error('[mail] could not send reset email:', err.message)); // eslint-disable-line no-console
  }
  return { message: RESET_SENT.replace('30', String(env.auth.resetTokenMinutes)) };
}

async function resetPassword({ token, password }, ctx) {
  return withTransaction(async (conn) => {
    const row = await repo.findResetTokenForUpdate(conn, sha256(token));
    if (!row) throw new AppError(400, 'INVALID_RESET_TOKEN', 'This reset link is invalid, already used or expired. Ask for a new one.');
    const user = await repo.findById(conn, row.userId);
    assertPassword(password, user);
    await repo.updatePassword(conn, user.id, await hashPassword(password));
    await repo.markResetTokenUsed(conn, row.id);
    await repo.revokeAllRefreshTokens(conn, user.id); // sign out every device
    await recordAudit(conn, { actor: user, action: 'PASSWORD_RESET', targetType: 'USER', targetId: user.id, ip: ctx.ip });
    return { message: 'Your password was changed. Sign in with the new password.' };
  });
}

async function getMe(userId) {
  const user = await repo.findById(pool, userId);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'This account no longer exists.');
  return toPublicUser(user);
}

async function updateMe(userId, body) {
  await repo.updateProfile(pool, userId, body);
  return getMe(userId);
}

async function changePassword(actor, { currentPassword, newPassword }, rawRefreshToken, ctx) {
  const user = await repo.findById(pool, actor.id);
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new AppError(400, 'WRONG_PASSWORD', 'Your current password is not correct.', [
      { field: 'currentPassword', message: 'This is not your current password.' },
    ]);
  }
  assertPassword(newPassword, user, 'newPassword');
  const keepFamily = await familyOf(rawRefreshToken);
  await withTransaction(async (conn) => {
    await repo.updatePassword(conn, user.id, await hashPassword(newPassword));
    await repo.revokeAllRefreshTokens(conn, user.id, keepFamily); // other devices are signed out
    await recordAudit(conn, { actor, action: 'PASSWORD_CHANGED', targetType: 'USER', targetId: user.id, ip: ctx.ip });
  });
  // Wait a second boundary so the new access token is newer than the password change.
  await new Promise((r) => setTimeout(r, 1000 - (Date.now() % 1000) + 5));
  const fresh = await repo.findById(pool, user.id);
  return { message: 'Your password was changed. Other devices were signed out.', accessToken: signAccessToken(fresh), user: toPublicUser(fresh) };
}

module.exports = { register, login, refresh, logout, forgotPassword, resetPassword, getMe, updateMe, changePassword, toPublicUser };
