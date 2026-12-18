// /api/notifications: the signed-in user's own notifications, nobody else's.
const express = require('express');
const { z } = require('zod');
const { pool } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { ok } = require('../../utils/http');
const validate = require('../../middleware/validate');
const requireRole = require('../../middleware/requireRole');
const { toIso } = require('../../shared/time');
const { positiveId } = require('../funds/fund.validators');

const listQuery = z.object({
  unread: z.preprocess((v) => v === '1' || v === 'true', z.boolean()).optional(),
  page: z.preprocess((v) => (v === '' || v === undefined ? undefined : v), z.coerce.number().int().min(1).default(1)),
  limit: z.preprocess((v) => (v === '' || v === undefined ? undefined : v), z.coerce.number().int().min(1).max(100).default(20)),
});

const toNotification = (n) => ({
  id: Number(n.id),
  category: n.category,
  title: n.title,
  body: n.body,
  link: n.link,
  read: Boolean(n.readAt),
  readAt: toIso(n.readAt),
  createdAt: toIso(n.createdAt),
});

async function unreadCount(userId) {
  const [[row]] = await pool.query('SELECT COUNT(*) AS n FROM notifications WHERE userId = ? AND readAt IS NULL', [userId]);
  return Number(row.n);
}

const router = express.Router();
router.use(requireRole.requireAuth);

router.get('/', validate({ query: listQuery }), async (req, res) => {
  const { unread, page, limit } = req.valid.query;
  const where = `userId = ?${unread ? ' AND readAt IS NULL' : ''}`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM notifications WHERE ${where}`, [req.user.id]);
  const [rows] = await pool.query(`SELECT * FROM notifications WHERE ${where} ORDER BY createdAt DESC, id DESC LIMIT ? OFFSET ?`, [req.user.id, limit, (page - 1) * limit]);
  ok(res, rows.map(toNotification), { page, limit, total: Number(total), totalPages: Math.ceil(total / limit), unread: await unreadCount(req.user.id) });
});

router.get('/unread-count', async (req, res) => ok(res, { unread: await unreadCount(req.user.id) }));

router.post('/read-all', async (req, res) => {
  const [r] = await pool.query('UPDATE notifications SET readAt = CURRENT_TIMESTAMP WHERE userId = ? AND readAt IS NULL', [req.user.id]);
  ok(res, { marked: r.affectedRows, unread: 0 });
});

router.post('/:id/read', validate({ params: z.object({ id: positiveId }) }), async (req, res) => {
  // Someone else's notification answers 404, the same as a missing one.
  const [r] = await pool.query('UPDATE notifications SET readAt = COALESCE(readAt, CURRENT_TIMESTAMP) WHERE id = ? AND userId = ?', [req.valid.params.id, req.user.id]);
  if (!r.affectedRows) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
  ok(res, { id: req.valid.params.id, read: true, unread: await unreadCount(req.user.id) });
});

module.exports = router;
