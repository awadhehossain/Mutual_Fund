const express = require('express');
const { z } = require('zod');
const validate = require('../../middleware/validate');
const requireRole = require('../../middleware/requireRole');
const { ok } = require('../../utils/http');
const v = require('./fund.validators');
const m = require('./fund.management');

// /api/manage: screens for fund managers (their AMC's funds) and administrators (all funds).
const manage = express.Router();
manage.use(requireRole('ADMIN', 'FUND_MANAGER'));
manage.get('/funds', validate({ query: v.manageListQuery }), async (req, res) => ok(res, await m.listManageable(req.user, req.valid.query)));
manage.get('/nav-submissions', validate({ query: v.submissionQuery }), async (req, res) =>
  ok(res, await m.listSubmissionsForUser(req.user, req.valid.query.status)),
);

// /api/admin/reviews: the administrator's review queue (four-eyes rule).
const reviews = express.Router();
reviews.use(requireRole('ADMIN'));
reviews.get('/', async (_req, res) => ok(res, await m.reviewQueue()));
reviews.get('/counts', async (_req, res) => ok(res, await m.reviewCounts()));
reviews.post('/nav/approve', validate({ body: v.approveBody }), async (req, res) =>
  ok(res, await m.approveNav(req.valid.body.ids, req.user, req.valid.body.note ?? null)),
);
reviews.post('/nav/reject', validate({ body: v.rejectBody }), async (req, res) => ok(res, await m.rejectNav(req.valid.body.ids, req.user, req.valid.body.note)));
reviews.post('/funds/:id/return', validate({ params: z.object({ id: v.positiveId }), body: v.returnBody }), async (req, res) =>
  ok(res, await m.returnFund(req.valid.params.id, req.user, req.valid.body.note)),
);

// /api/amcs: public pages for asset management companies (built from published funds).
const amcs = express.Router();
amcs.get('/', async (_req, res) => ok(res, await m.listAmcs()));
amcs.get('/:name', validate({ params: v.amcParam }), async (req, res) => ok(res, await m.getAmc(req.valid.params.name)));

module.exports = { manageRoutes: manage, reviewRoutes: reviews, amcRoutes: amcs };
