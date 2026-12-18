const express = require('express');
const AppError = require('../../utils/AppError');
const { ok } = require('../../utils/http');
const validate = require('../../middleware/validate');
const requireRole = require('../../middleware/requireRole');
const v = require('./portfolio.validators');
const requests = require('./request.service');
const portfolio = require('./portfolio.service');
const report = require('./report.service');

const investor = requireRole('INVESTOR');

function idempotencyKey(req) {
  const raw = req.get('Idempotency-Key');
  if (raw === undefined) throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Send an Idempotency-Key header with a UUID, so a retry cannot create a second request.');
  const parsed = v.uuidKey.safeParse(raw);
  if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0].message, [{ field: 'Idempotency-Key', message: parsed.error.issues[0].message }]);
  return parsed.data;
}

// ---------- /api/investment-requests and /api/withdrawal-requests ----------
function requestRouter(kind) {
  const r = express.Router();
  r.use(investor);
  r.post('/simulate', validate({ body: kind === 'INVESTMENT' ? v.investmentBody : v.withdrawalBody }), async (req, res) => {
    const key = idempotencyKey(req);
    const result = kind === 'INVESTMENT' ? await requests.simulateInvestment(req.user, req.valid.body, key, req.ip) : await requests.simulateWithdrawal(req.user, req.valid.body, key, req.ip);
    ok(res, result, undefined, result.replayed ? 200 : 201);
  });
  r.get('/:id', validate({ params: v.idParam }), async (req, res) => ok(res, await requests.getMyRequest(kind, req.valid.params.id, req.user)));
  r.post('/:id/cancel', validate({ params: v.idParam }), async (req, res) => ok(res, await requests.cancelRequest(kind, req.valid.params.id, req.user, req.ip)));
  return r;
}
const investmentRequestRoutes = requestRouter('INVESTMENT');
const withdrawalRequestRoutes = requestRouter('WITHDRAWAL');

// ---------- /api/portfolio (the signed-in investor's own, nobody else's) ----------
const portfolioRoutes = express.Router();
portfolioRoutes.use(investor);
portfolioRoutes.get('/', async (req, res) => ok(res, await portfolio.summary(req.user)));
portfolioRoutes.get('/history', async (req, res) => ok(res, await portfolio.history(req.user)));
portfolioRoutes.get('/requests', validate({ query: v.requestListQuery }), async (req, res) => ok(res, await requests.myRequests(req.user, req.valid.query)));
portfolioRoutes.get('/limits', async (_req, res) => ok(res, await requests.requestLimits()));
portfolioRoutes.get('/report', validate({ query: v.reportQuery }), async (req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Cache-Control', 'no-store');
  if (req.valid.query.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="fundbridge-portfolio-${stamp}.csv"`);
    return res.send(await report.csvReport(req.user));
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="fundbridge-portfolio-${stamp}.pdf"`);
  return res.send(await report.pdfReport(req.user));
});

// ---------- /api/admin/requests ----------
const adminRequestRoutes = express.Router();
adminRequestRoutes.use(requireRole('ADMIN'));
adminRequestRoutes.get('/', validate({ query: v.requestListQuery }), async (req, res) => {
  const r = await requests.adminQueue(req.valid.query);
  ok(res, r.data, r.meta);
});
adminRequestRoutes.post('/:kind/:id/approve', validate({ params: v.kindParam, body: v.reviewBody }), async (req, res) =>
  ok(res, await requests.approve(req.valid.params.kind, req.valid.params.id, req.user, req.valid.body.note || null, req.ip)),
);
adminRequestRoutes.post('/:kind/:id/reject', validate({ params: v.kindParam, body: v.rejectBody }), async (req, res) =>
  ok(res, await requests.reject(req.valid.params.kind, req.valid.params.id, req.user, req.valid.body.note, req.ip)),
);

module.exports = { investmentRequestRoutes, withdrawalRequestRoutes, portfolioRoutes, adminRequestRoutes };
