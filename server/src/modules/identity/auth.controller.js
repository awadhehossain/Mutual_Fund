const env = require('../../config/env');
const { ok } = require('../../utils/http');
const service = require('./auth.service');

const COOKIE = 'fb_refresh';
const cookiePath = `${env.apiPrefix}/auth`;

// httpOnly: page scripts can't read it. SameSite=Strict: other sites can't make the browser send it.
// Path: sent only to /api/auth/*, not with every API call.
function setRefreshCookie(res, issued) {
  res.cookie(COOKIE, issued.refreshToken, {
    httpOnly: true,
    secure: env.auth.cookieSecure,
    sameSite: 'strict',
    path: cookiePath,
    expires: issued.refreshExpiresAt,
  });
}

const clearRefreshCookie = (res) => res.clearCookie(COOKIE, { httpOnly: true, secure: env.auth.cookieSecure, sameSite: 'strict', path: cookiePath });
const ctxOf = (req) => ({ ip: req.ip, userAgent: req.get('User-Agent') || null });

async function register(req, res) {
  const issued = await service.register(req.valid.body, ctxOf(req));
  setRefreshCookie(res, issued);
  ok(res, issued.session, undefined, 201);
}

async function login(req, res) {
  const issued = await service.login(req.valid.body, ctxOf(req));
  setRefreshCookie(res, issued);
  ok(res, issued.session);
}

async function refresh(req, res) {
  try {
    const issued = await service.refresh(req.cookies[COOKIE], ctxOf(req));
    setRefreshCookie(res, issued);
    ok(res, issued.session);
  } catch (err) {
    if (err.status === 401) clearRefreshCookie(res);
    throw err;
  }
}

async function logout(req, res) {
  await service.logout(req.cookies[COOKIE]);
  clearRefreshCookie(res);
  ok(res, { message: 'Signed out.' });
}

const forgotPassword = async (req, res) => ok(res, await service.forgotPassword(req.valid.body, ctxOf(req)));
const resetPassword = async (req, res) => {
  const result = await service.resetPassword(req.valid.body, ctxOf(req));
  clearRefreshCookie(res);
  ok(res, result);
};

const getMe = async (req, res) => ok(res, await service.getMe(req.user.id));
const updateMe = async (req, res) => ok(res, await service.updateMe(req.user.id, req.valid.body));
const changePassword = async (req, res) =>
  ok(res, await service.changePassword(req.user, req.valid.body, req.cookies[COOKIE], ctxOf(req)));

module.exports = { register, login, refresh, logout, forgotPassword, resetPassword, getMe, updateMe, changePassword };
