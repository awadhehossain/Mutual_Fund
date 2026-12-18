const express = require('express');
const AppError = require('../../utils/AppError');
const { ok } = require('../../utils/http');
const validate = require('../../middleware/validate');
const requireRole = require('../../middleware/requireRole');
const { pdfUpload } = require('../../middleware/upload');
const v = require('./campaign.validators');
const s = require('./campaign.service');
const { runConsultationJobs } = require('../consultations/consultation.service');

const organizer = requireRole('ORGANIZER');
const investor = requireRole('INVESTOR');

// ---------- /api/campaigns ----------
const campaignRoutes = express.Router();

// Fixed words before '/:id'.
campaignRoutes.get('/', validate({ query: v.publicListQuery }), async (req, res) => {
  const r = await s.listPublic(req.valid.query);
  ok(res, r.data, r.meta);
});
campaignRoutes.get('/categories', async (_req, res) => ok(res, await s.listCategories()));
campaignRoutes.get('/limits', async (_req, res) => ok(res, await s.limits()));
campaignRoutes.get('/mine', organizer, validate({ query: v.mineQuery }), async (req, res) => {
  const r = await s.listMine(req.user, req.valid.query);
  ok(res, r.data, r.meta);
});

campaignRoutes.get('/:id', validate({ params: v.idParam }), async (req, res) => ok(res, await s.getCampaign(req.valid.params.id, req.user)));
campaignRoutes.get('/:id/documents/:docId/download', validate({ params: v.docParams }), async (req, res) => {
  const { filePath, doc } = await s.getDocumentFile(req.valid.params.id, req.valid.params.docId, req.user);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.download(filePath, doc.originalFileName, { headers: { 'Content-Type': 'application/pdf' } });
});

// Organizer: own campaigns only (checked in the service, 403 for others).
campaignRoutes.post('/', organizer, validate({ body: v.campaignCreateBody }), async (req, res) =>
  ok(res, await s.createCampaign(req.user, req.valid.body), undefined, 201),
);
campaignRoutes.put('/:id', organizer, validate({ params: v.idParam, body: v.campaignUpdateBody }), async (req, res) =>
  ok(res, await s.updateCampaign(req.valid.params.id, req.user, req.valid.body)),
);
campaignRoutes.post('/:id/documents', organizer, pdfUpload, validate({ params: v.idParam, body: v.documentBody }), async (req, res) =>
  ok(res, await s.uploadDocument(req.valid.params.id, req.file, req.valid.body, req.user), undefined, 201),
);
campaignRoutes.delete('/:id/documents/:docId', organizer, validate({ params: v.docParams }), async (req, res) =>
  ok(res, await s.deleteDocument(req.valid.params.id, req.valid.params.docId, req.user)),
);
campaignRoutes.post('/:id/updates', organizer, validate({ params: v.idParam, body: v.updateBody }), async (req, res) =>
  ok(res, await s.postUpdate(req.valid.params.id, req.user, req.valid.body), undefined, 201),
);
campaignRoutes.post('/:id/final-milestone', organizer, validate({ params: v.idParam, body: v.milestoneBody }), async (req, res) =>
  ok(res, await s.markFinalMilestone(req.valid.params.id, req.user, req.valid.body.note)),
);

// Status changes: owner (submit, cancel) or administrator (review, open, suspend…). The transition table decides.
campaignRoutes.post('/:id/transition', requireRole('ORGANIZER', 'ADMIN'), validate({ params: v.idParam, body: v.transitionBody }), async (req, res) =>
  ok(res, await s.transition(req.valid.params.id, req.valid.body.to, req.valid.body.comment, req.user, req.ip)),
);

// Investor: simulated contribution. Idempotency-Key header makes retries safe.
campaignRoutes.post('/:id/contributions', investor, validate({ params: v.idParam, body: v.contributionBody }), async (req, res) => {
  const raw = req.get('Idempotency-Key');
  let key = null;
  if (raw !== undefined) {
    const parsed = v.idempotencyKey.safeParse(raw);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0].message, [{ field: 'Idempotency-Key', message: parsed.error.issues[0].message }]);
    key = parsed.data;
  }
  const r = await s.contribute(req.valid.params.id, req.valid.body.amountBdt, key, req.user);
  ok(res, r, undefined, r.replayed ? 200 : 201);
});

// ---------- /api/contributions ----------
const contributionRoutes = express.Router();
contributionRoutes.get('/mine', investor, async (req, res) => ok(res, await s.myContributions(req.user)));

// ---------- /api/organizer ----------
const organizerRoutes = express.Router();
organizerRoutes.use(organizer);
organizerRoutes.get('/profile', async (req, res) => ok(res, await s.getOrganizerProfile(req.user)));
organizerRoutes.put('/profile', validate({ body: v.organizerProfileBody }), async (req, res) => ok(res, await s.saveOrganizerProfile(req.user, req.valid.body)));

// ---------- /api/admin/campaigns and /api/admin/settings ----------
const adminCampaignRoutes = express.Router();
adminCampaignRoutes.use(requireRole('ADMIN'));
adminCampaignRoutes.get('/', validate({ query: v.adminListQuery }), async (req, res) => {
  const r = await s.adminList(req.valid.query);
  ok(res, r.data, r.meta);
});
// Runs the deadline / start-date job now (it also runs every few minutes on its own).
adminCampaignRoutes.post('/run-schedule', async (_req, res) => ok(res, { ...(await s.runScheduledJobs()), consultations: await runConsultationJobs() }));

const adminSettingsRoutes = express.Router();
adminSettingsRoutes.use(requireRole('ADMIN'));
adminSettingsRoutes.get('/crowdfunding', async (_req, res) => ok(res, await s.getAdminSettings()));
adminSettingsRoutes.put('/crowdfunding', validate({ body: v.settingsBody }), async (req, res) => ok(res, await s.updateAdminSettings(req.valid.body, req.user, req.ip)));

module.exports = { campaignRoutes, contributionRoutes, organizerRoutes, adminCampaignRoutes, adminSettingsRoutes };
