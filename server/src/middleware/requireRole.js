const AppError = require('../utils/AppError');
const { hasAnyRole } = require('../shared/roles');

/** 401 when nobody is signed in. */
function requireAuth(req, _res, next) {
  if (!req.user) return next(new AppError(401, 'AUTH_REQUIRED', 'You need to sign in to do this.'));
  return next();
}

/**
 * Allows the request only for signed-in users who hold at least one of the given roles.
 * 401 when nobody is signed in, 403 when the role is wrong. Ownership checks (is this *your*
 * fund, campaign or portfolio) happen in the services.
 */
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new AppError(401, 'AUTH_REQUIRED', 'You need to sign in to do this.'));
    if (!hasAnyRole(req.user, roles)) {
      return next(new AppError(403, 'FORBIDDEN_ROLE', `This action needs one of these roles: ${roles.join(', ')}.`));
    }
    return next();
  };
}

module.exports = requireRole;
module.exports.requireAuth = requireAuth;
