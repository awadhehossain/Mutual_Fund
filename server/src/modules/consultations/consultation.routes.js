const express = require('express');
const { z } = require('zod');
const { ok } = require('../../utils/http');
const validate = require('../../middleware/validate');
const requireRole = require('../../middleware/requireRole');
const { positiveId } = require('../funds/fund.validators');
const s = require('./consultation.service');

const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
const idParam = z.object({ id: positiveId });
const tags = (max) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? v.split(',') : v || []),
    z.array(z.string().trim().min(2).max(40)).max(max).transform((a) => [...new Set(a.filter(Boolean))]),
  );

const profileBody = z
  .object({
    headline: z.string().trim().min(10, 'Write at least 10 characters').max(150),
    bio: z.preprocess(emptyToNull, z.string().trim().max(3000).nullable()),
    specialties: tags(8),
    languages: tags(5).refine((a) => a.length > 0, 'Name at least one language'),
    qualifications: z.preprocess(emptyToNull, z.string().trim().max(300).nullable()),
    sessionMinutes: z.coerce.number().int().refine((n) => [20, 30, 45, 60].includes(n), 'Choose 20, 30, 45 or 60 minutes'),
    acceptingBookings: z.boolean(),
  })
  .strict();

// An ISO time with its offset, e.g. 2026-12-20T15:00:00+06:00 (the screens send Bangladesh time).
const slotBody = z
  .object({
    startsAt: z.iso.datetime({ offset: true, error: 'Send the start as an ISO date and time with its offset' }).refine((s) => new Date(s).getUTCMinutes() % 5 === 0, 'Start on a 5-minute mark'),
    repeatWeeks: z.coerce.number().int().min(1).max(8).default(1),
  })
  .strict();

const bookBody = z
  .object({
    slotId: positiveId,
    topic: z.string().trim().min(5, 'Say in a few words what you want to talk about').max(150),
    question: z.preprocess(emptyToNull, z.string().trim().max(2000).nullable()),
  })
  .strict();

const reasonBody = z.object({ reason: z.preprocess(emptyToNull, z.string().trim().max(500).nullable()) });
const confirmBody = z.object({
  meetingLink: z.preprocess(emptyToNull, z.string().trim().max(255).url('Enter a full https:// address').refine((u) => u.startsWith('https://'), 'Use an https:// link').nullable()),
});
const completeBody = z.object({ note: z.preprocess(emptyToNull, z.string().trim().max(1000).nullable()) });
const messageBody = z.object({ text: z.string().trim().min(1, 'Write a message').max(2000) });
const messagesQuery = z.object({ after: z.preprocess((v) => (v === '' || v === undefined ? 0 : v), z.coerce.number().int().min(0)) });

// ---------- /api/experts (public directory) ----------
const expertRoutes = express.Router();
expertRoutes.get('/', async (_req, res) => ok(res, await s.listExperts()));
expertRoutes.get('/:id', validate({ params: idParam }), async (req, res) => ok(res, await s.getExpert(req.valid.params.id)));

// ---------- /api/expert (the signed-in expert's own profile and availability) ----------
const myExpertRoutes = express.Router();
myExpertRoutes.use(requireRole('EXPERT'));
myExpertRoutes.get('/profile', async (req, res) => ok(res, await s.getMyProfile(req.user)));
myExpertRoutes.put('/profile', validate({ body: profileBody }), async (req, res) => ok(res, await s.saveMyProfile(req.user, req.valid.body)));
myExpertRoutes.get('/slots', async (req, res) => ok(res, await s.mySlots(req.user)));
myExpertRoutes.post('/slots', validate({ body: slotBody }), async (req, res) => ok(res, await s.addSlots(req.user, req.valid.body), undefined, 201));
myExpertRoutes.delete('/slots/:id', validate({ params: idParam }), async (req, res) => ok(res, await s.withdrawSlot(req.user, req.valid.params.id)));

// ---------- /api/consultations (only the investor and the expert of a booking) ----------
const consultationRoutes = express.Router();
consultationRoutes.use(requireRole.requireAuth);
consultationRoutes.post('/', requireRole('INVESTOR'), validate({ body: bookBody }), async (req, res) => ok(res, await s.book(req.user, req.valid.body), undefined, 201));
consultationRoutes.get('/mine', async (req, res) => ok(res, await s.listMine(req.user)));
consultationRoutes.get('/:id', validate({ params: idParam }), async (req, res) => ok(res, await s.get(req.valid.params.id, req.user)));
consultationRoutes.post('/:id/confirm', validate({ params: idParam, body: confirmBody }), async (req, res) =>
  ok(res, await s.move(req.valid.params.id, req.user, 'CONFIRMED', { meetingLink: req.valid.body.meetingLink })),
);
consultationRoutes.post('/:id/decline', validate({ params: idParam, body: reasonBody }), async (req, res) =>
  ok(res, await s.move(req.valid.params.id, req.user, 'DECLINED', { reason: req.valid.body.reason })),
);
consultationRoutes.post('/:id/cancel', validate({ params: idParam, body: reasonBody }), async (req, res) =>
  ok(res, await s.move(req.valid.params.id, req.user, 'CANCELLED', { reason: req.valid.body.reason })),
);
consultationRoutes.post('/:id/complete', validate({ params: idParam, body: completeBody }), async (req, res) =>
  ok(res, await s.move(req.valid.params.id, req.user, 'COMPLETED', { note: req.valid.body.note })),
);
consultationRoutes.get('/:id/messages', validate({ params: idParam, query: messagesQuery }), async (req, res) =>
  ok(res, await s.listMessages(req.valid.params.id, req.user, req.valid.query.after)),
);
consultationRoutes.post('/:id/messages', validate({ params: idParam, body: messageBody }), async (req, res) =>
  ok(res, await s.sendMessage(req.valid.params.id, req.user, req.valid.body.text), undefined, 201),
);

module.exports = { expertRoutes, myExpertRoutes, consultationRoutes };
