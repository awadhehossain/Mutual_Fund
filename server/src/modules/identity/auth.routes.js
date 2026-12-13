const express = require('express');
const { rateLimit } = require('express-rate-limit');
const env = require('../../config/env');
const validate = require('../../middleware/validate');
const { requireAuth } = require('../../middleware/requireRole');
const { rateLimitHandler } = require('../../middleware/rateLimitHandler');
const v = require('./auth.validators');
const c = require('./auth.controller');

// Sign-in, registration and password reset are limited per IP address to slow down guessing.
const authLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: env.auth.rateLimitPer5Min,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.nodeEnv === 'test',
  handler: rateLimitHandler('Too many attempts from this network. Wait a few minutes and try again.'),
});
const refreshLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.nodeEnv === 'test',
  handler: rateLimitHandler(),
});

const auth = express.Router();
auth.post('/register', authLimiter, validate({ body: v.registerBody }), c.register);
auth.post('/login', authLimiter, validate({ body: v.loginBody }), c.login);
auth.post('/refresh', refreshLimiter, c.refresh);
auth.post('/logout', c.logout);
auth.post('/forgot-password', authLimiter, validate({ body: v.forgotBody }), c.forgotPassword);
auth.post('/reset-password', authLimiter, validate({ body: v.resetBody }), c.resetPassword);

// The signed-in user's own account. The refresh cookie is scoped to /api/auth, so the
// password change lives there too (it needs the cookie to keep this device signed in).
auth.post('/change-password', requireAuth, validate({ body: v.changePasswordBody }), c.changePassword);

const me = express.Router();
me.get('/', requireAuth, c.getMe);
me.patch('/', requireAuth, validate({ body: v.profileBody }), c.updateMe);

module.exports = { authRoutes: auth, meRoutes: me };
