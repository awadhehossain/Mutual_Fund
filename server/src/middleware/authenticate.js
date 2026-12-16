const AppError = require('../utils/AppError');
const { verifyAccessToken } = require('../modules/identity/tokens');
const users = require('../modules/identity/user.repository');
const { pool } = require('../config/db');
const { fromDb } = require('../shared/time');

/**
 * Reads "Authorization: Bearer <access token>". With a valid token, req.user becomes
 * { id, email, fullName, roles, amcName }. Without a header the request continues as a guest.
 *
 * The user is loaded from the database on every request, so a role change or a disabled
 * account takes effect at once instead of when the 15-minute token runs out.
 */
async function authenticate(req, _res, next) {
  const header = req.get('Authorization');
  if (!header) return next();
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return next(new AppError(401, 'INVALID_TOKEN', 'The Authorization header must be "Bearer <token>".'));

  let payload;
  try {
    payload = verifyAccessToken(match[1]);
  } catch (err) {
    if (err.name === 'TokenExpiredError') return next(new AppError(401, 'TOKEN_EXPIRED', 'Your session expired. Please sign in again.'));
    return next(new AppError(401, 'INVALID_TOKEN', 'The access token is not valid.'));
  }

  const user = await users.findById(pool, Number(payload.sub));
  if (!user || user.status !== 'ACTIVE') return next(new AppError(401, 'INVALID_TOKEN', 'This account can no longer sign in.'));
  // A token signed before the last password change is no longer accepted (compared in milliseconds;
  // tokens without iatMs fall back to their whole-second iat).
  const changed = fromDb(user.passwordChangedAt);
  const issuedMs = typeof payload.iatMs === 'number' ? payload.iatMs : payload.iat * 1000;
  if (changed && issuedMs < changed.getTime()) {
    return next(new AppError(401, 'TOKEN_REVOKED', 'Your password was changed. Please sign in again.'));
  }
  req.user = { id: user.id, email: user.email, fullName: user.fullName, roles: user.roles, amcName: user.amcName };
  return next();
}

module.exports = authenticate;
