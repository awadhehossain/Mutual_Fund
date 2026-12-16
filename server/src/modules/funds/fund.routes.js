const express = require('express');
const c = require('./fund.controller');
const m = require('./fund.management');
const { ok } = require('../../utils/http');
const v = require('./fund.validators');
const validate = require('../../middleware/validate');
const requireRole = require('../../middleware/requireRole');
const { pdfUpload, csvUpload } = require('../../middleware/upload');

const router = express.Router();
const canWrite = requireRole('ADMIN', 'FUND_MANAGER');

// IMPORTANT: '/filters' and '/compare' must be registered BEFORE '/:id',
// otherwise Express would treat the word "compare" as a fund id.
router.get('/', validate({ query: v.listQuery }), c.list);
router.get('/filters', c.filters);
router.get('/compare', validate({ query: v.compareQuery }), c.compare);

// Public reads (PUBLISHED funds only)
router.get('/:id', validate({ params: v.idParam }), c.getOne);
router.get('/:id/nav', validate({ params: v.idParam, query: v.navHistoryQuery }), c.navHistory);
router.get('/:id/performance', validate({ params: v.idParam }), c.performance);
router.get('/:id/documents', validate({ params: v.idParam }), c.documents);
router.get('/:id/documents/:docId/download', validate({ params: v.docParams }), c.downloadDocument);
router.get('/:id/dividends', validate({ params: v.idParam }), async (req, res) => ok(res, await m.listDividends(req.valid.params.id, req.user)));

// Writes (ADMIN or FUND_MANAGER of the same AMC)
router.post('/', canWrite, validate({ body: v.fundBody }), c.create);
router.put('/:id', canWrite, validate({ params: v.idParam, body: v.fundBody }), c.update);
router.patch('/:id/status', canWrite, validate({ params: v.idParam, body: v.statusBody }), c.changeStatus);
router.delete('/:id', canWrite, validate({ params: v.idParam }), c.archive);

router.post('/:id/nav/import', canWrite, csvUpload, validate({ params: v.idParam, query: v.navWriteQuery }), c.importNav);
router.post('/:id/nav', canWrite, validate({ params: v.idParam, query: v.navWriteQuery, body: v.navCreateBody }), c.addNav);
router.put('/:id/nav/:navId', canWrite, validate({ params: v.navParams, body: v.navUpdateBody }), c.updateNav);
router.delete('/:id/nav/:navId', canWrite, validate({ params: v.navParams }), c.deleteNav);

router.post('/:id/documents', canWrite, pdfUpload, validate({ params: v.idParam, body: v.documentBody }), c.uploadDocument);
router.delete('/:id/documents/:docId', canWrite, validate({ params: v.docParams }), c.deleteDocument);

// Part 2: dividends, NAV submissions and review requests
router.post('/:id/dividends', canWrite, validate({ params: v.idParam, body: v.dividendBody }), async (req, res) =>
  ok(res, await m.addDividend(req.valid.params.id, req.valid.body, req.user), undefined, 201),
);
router.delete('/:id/dividends/:dividendId', canWrite, validate({ params: v.dividendParams }), async (req, res) =>
  ok(res, await m.deleteDividend(req.valid.params.id, req.valid.params.dividendId, req.user)),
);
router.get('/:id/nav-submissions', canWrite, validate({ params: v.idParam, query: v.submissionQuery }), async (req, res) =>
  ok(res, await m.listFundSubmissions(req.valid.params.id, req.user, req.valid.query.status)),
);
router.post('/:id/submit-review', canWrite, validate({ params: v.idParam }), async (req, res) =>
  ok(res, await m.submitForReview(req.valid.params.id, req.user)),
);

module.exports = router;
