const AppError = require('../utils/AppError');

/** express-rate-limit handler that answers in the team's JSON error shape (status 429). */
function rateLimitHandler(message = 'Too many requests. Please wait a minute and try again.') {
  return (req, res, next) => next(new AppError(429, 'RATE_LIMITED', message));
}

module.exports = { rateLimitHandler };
