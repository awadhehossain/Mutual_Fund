const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');

// Access token: a short-lived JWT (15 minutes) sent in the Authorization header.
// Refresh token: a random string in an httpOnly cookie; only its SHA-256 hash is stored.

const ISSUER = 'fundbridge';

function signAccessToken(user) {
  // iatMs: signing time in milliseconds, compared with users.passwordChangedAt (see authenticate.js).
  return jwt.sign({ typ: 'access', iatMs: Date.now() }, env.auth.jwtSecret, {
    algorithm: 'HS256',
    subject: String(user.id),
    issuer: ISSUER,
    expiresIn: `${env.auth.accessTokenMinutes}m`,
  });
}

function verifyAccessToken(token) {
  const payload = jwt.verify(token, env.auth.jwtSecret, { algorithms: ['HS256'], issuer: ISSUER });
  if (payload.typ !== 'access') throw new jwt.JsonWebTokenError('wrong token type');
  return payload;
}

/** A random, URL-safe token (256 bits) for refresh and password-reset links. */
const newRandomToken = () => crypto.randomBytes(32).toString('base64url');
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

module.exports = { signAccessToken, verifyAccessToken, newRandomToken, sha256 };
