const express = require('express');
const { z } = require('zod');
const { pool } = require('../../config/db');
const validate = require('../../middleware/validate');
const requireRole = require('../../middleware/requireRole');
const AppError = require('../../utils/AppError');
const { ok } = require('../../utils/http');
const { toIso } = require('../../shared/time');
const fundRepo = require('../funds/fund.repository');
const { toListItem } = require('../funds/fund.service');

// An investor's watchlist: funds they follow. Private: each user only ever sees their own.
const MAX_WATCHLIST = 50;
const fundIdParam = z.object({ fundId: z.coerce.number().int().positive('Must be a positive whole number') });

const router = express.Router();
router.use(requireRole('INVESTOR'));

router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT ${fundRepo.LIST_COLUMNS}, w.createdAt AS addedAt
       FROM fundWatchlists w JOIN funds f ON f.id = w.fundId
      WHERE w.userId = ? AND f.status = 'PUBLISHED'
      ORDER BY w.createdAt DESC`,
    [req.user.id],
  );
  ok(res, rows.map((r) => ({ ...toListItem(r), addedAt: toIso(r.addedAt) })));
});

router.put('/:fundId', validate({ params: fundIdParam }), async (req, res) => {
  const { fundId } = req.valid.params;
  const fund = await fundRepo.findFundById(pool, fundId);
  if (!fund || fund.status !== 'PUBLISHED') throw new AppError(404, 'FUND_NOT_FOUND', `Fund ${fundId} was not found.`);
  const [[{ count }]] = await pool.query('SELECT COUNT(*) AS count FROM fundWatchlists WHERE userId = ?', [req.user.id]);
  const [[already]] = await pool.query('SELECT COUNT(*) AS n FROM fundWatchlists WHERE userId = ? AND fundId = ?', [req.user.id, fundId]);
  if (!already.n && count >= MAX_WATCHLIST) {
    throw new AppError(422, 'WATCHLIST_FULL', `Your watchlist can hold up to ${MAX_WATCHLIST} funds. Remove one first.`);
  }
  await pool.query('INSERT IGNORE INTO fundWatchlists (userId, fundId) VALUES (?, ?)', [req.user.id, fundId]);
  ok(res, { fundId, watching: true });
});

router.delete('/:fundId', validate({ params: fundIdParam }), async (req, res) => {
  await pool.query('DELETE FROM fundWatchlists WHERE userId = ? AND fundId = ?', [req.user.id, req.valid.params.fundId]);
  ok(res, { fundId: req.valid.params.fundId, watching: false });
});

module.exports = router;
