const crypto = require('crypto');

/** Gives every request an id. Errors return it as traceId, so a user's report can be matched to the server log. */
function requestId(req, res, next) {
  req.id = crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
}

module.exports = requestId;
