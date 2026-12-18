const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const { ok } = require('../../utils/http');
const validate = require('../../middleware/validate');
const requireRole = require('../../middleware/requireRole');
const { positiveId } = require('../funds/fund.validators');
const s = require('./complaint.service');

const evidenceUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('file');
const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
const upper = (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v);

const createBody = z
  .object({
    category: z.preprocess(upper, z.enum(['ACCOUNT', 'FUND_DATA', 'CAMPAIGN', 'REQUEST', 'CONSULTATION', 'TECHNICAL', 'OTHER'], { error: 'Choose a category' })),
    subject: z.string().trim().min(5, 'Write at least 5 characters').max(150),
    description: z.string().trim().min(20, 'Describe what happened in at least 20 characters').max(5000),
    // Only a path inside FundBridge, so a complaint can't carry a link to another site.
    relatedLink: z.preprocess(emptyToNull, z.string().trim().max(255).regex(/^\/[A-Za-z0-9/_\-?=&.%]*$/, 'Paste the part of the FundBridge address that starts with /').nullable()),
  })
  .strict();
const idParam = z.object({ id: positiveId });
const attParams = z.object({ id: positiveId, attId: positiveId });
const textBody = (min, label) => z.object({ text: z.string().trim().min(min, label).max(3000) });
const adminQuery = z.object({
  status: z.preprocess((v) => upper(emptyToNull(v)) ?? undefined, z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'WITHDRAWN']).optional()),
  assigned: z.preprocess((v) => emptyToNull(v) ?? undefined, z.enum(['me', 'unassigned', 'any']).optional()),
  category: z.preprocess((v) => upper(emptyToNull(v)) ?? undefined, z.enum(['ACCOUNT', 'FUND_DATA', 'CAMPAIGN', 'REQUEST', 'CONSULTATION', 'TECHNICAL', 'OTHER']).optional()),
});

// ---------- /api/complaints (signed-in users; own complaints, admins see all) ----------
const complaintRoutes = express.Router();
complaintRoutes.use(requireRole.requireAuth);
complaintRoutes.post('/', validate({ body: createBody }), async (req, res) => ok(res, await s.create(req.user, req.valid.body), undefined, 201));
complaintRoutes.get('/mine', async (req, res) => ok(res, await s.listMine(req.user)));
complaintRoutes.get('/:id', validate({ params: idParam }), async (req, res) => ok(res, await s.get(req.valid.params.id, req.user)));
complaintRoutes.post('/:id/comments', validate({ params: idParam, body: textBody(2, 'Write a message') }), async (req, res) =>
  ok(res, await s.comment(req.valid.params.id, req.user, req.valid.body.text), undefined, 201),
);
complaintRoutes.post('/:id/withdraw', validate({ params: idParam }), async (req, res) => ok(res, await s.move(req.valid.params.id, req.user, 'WITHDRAWN', null, req.ip)));
complaintRoutes.post('/:id/reopen', validate({ params: idParam, body: z.object({ text: z.string().trim().max(3000).optional() }) }), async (req, res) =>
  ok(res, await s.move(req.valid.params.id, req.user, 'IN_PROGRESS', req.valid.body.text, req.ip)),
);
complaintRoutes.post('/:id/attachments', evidenceUpload, validate({ params: idParam }), async (req, res) => ok(res, await s.addAttachment(req.valid.params.id, req.user, req.file), undefined, 201));
complaintRoutes.get('/:id/attachments/:attId/download', validate({ params: attParams }), async (req, res) => {
  const { filePath, file } = await s.getAttachment(req.valid.params.id, req.valid.params.attId, req.user);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.download(filePath, file.originalFileName, { headers: { 'Content-Type': file.mimeType } });
});

// ---------- /api/admin/complaints ----------
const adminComplaintRoutes = express.Router();
adminComplaintRoutes.use(requireRole('ADMIN'));
adminComplaintRoutes.get('/', validate({ query: adminQuery }), async (req, res) => {
  const r = await s.adminList(req.user, req.valid.query);
  ok(res, r.data, r.meta);
});
adminComplaintRoutes.get('/assignees', async (_req, res) => ok(res, await s.assignees()));
adminComplaintRoutes.post('/:id/assign', validate({ params: idParam, body: z.object({ assigneeId: positiveId.optional() }) }), async (req, res) =>
  ok(res, await s.assign(req.valid.params.id, req.user, req.valid.body.assigneeId, req.ip)),
);
adminComplaintRoutes.post('/:id/resolve', validate({ params: idParam, body: z.object({ text: z.string().trim().max(3000).optional() }) }), async (req, res) =>
  ok(res, await s.move(req.valid.params.id, req.user, 'RESOLVED', req.valid.body.text, req.ip)),
);

module.exports = { complaintRoutes, adminComplaintRoutes };
