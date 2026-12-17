const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { z } = require('zod');
const env = require('../../config/env');
const { ok } = require('../../utils/http');
const validate = require('../../middleware/validate');
const requireRole = require('../../middleware/requireRole');
const { rateLimitHandler } = require('../../middleware/rateLimitHandler');
const { positiveId } = require('../funds/fund.validators');
const s = require('./assistant.service');

const chatBody = z
  .object({
    message: z.string().trim().min(2, 'Ask a question').max(1000, 'Keep the question under 1,000 characters'),
    conversationId: positiveId.optional(),
    scope: z
      .object({
        type: z.enum(['GENERAL', 'FUND', 'CAMPAIGN', 'PORTFOLIO']),
        id: positiveId.optional(),
      })
      .refine((sc) => !['FUND', 'CAMPAIGN'].includes(sc.type) || sc.id, 'A fund or campaign scope needs its id')
      .optional(),
  })
  .strict();

// Per signed-in user, so one person can't use up the assistant for everyone.
const askLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: env.ai.rateLimitPer5Min,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `ai:${req.user.id}`,
  handler: rateLimitHandler('You have asked the assistant many questions in a short time. Wait a few minutes and try again.'),
});

const assistantRoutes = express.Router();
assistantRoutes.use(requireRole.requireAuth);
assistantRoutes.get('/status', async (req, res) => ok(res, await s.status(req.user)));
assistantRoutes.post('/chat', askLimiter, validate({ body: chatBody }), async (req, res) => ok(res, await s.chat(req.user, req.valid.body)));
assistantRoutes.get('/conversations', async (req, res) => ok(res, await s.listConversations(req.user)));
assistantRoutes.get('/conversations/:id', validate({ params: z.object({ id: positiveId }) }), async (req, res) => ok(res, await s.getConversation(req.user, req.valid.params.id)));
assistantRoutes.delete('/conversations/:id', validate({ params: z.object({ id: positiveId }) }), async (req, res) =>
  ok(res, await s.deleteConversation(req.user, req.valid.params.id)),
);

const adminAiRoutes = express.Router();
adminAiRoutes.use(requireRole('ADMIN'));
adminAiRoutes.get('/', async (_req, res) => ok(res, await s.adminStatus()));
adminAiRoutes.post('/sync', async (_req, res) => ok(res, await s.sync()));

module.exports = { assistantRoutes, adminAiRoutes };
