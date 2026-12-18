/**
 * In-app notifications. Call notify() with the SAME connection as the change it reports, inside
 * that change's transaction: if the change rolls back, so does its notification.
 */
const CATEGORIES = ['REQUEST', 'CONTRIBUTION', 'CAMPAIGN', 'CAMPAIGN_UPDATE', 'NAV', 'FUND_REVIEW', 'CONSULTATION', 'COMPLAINT', 'SYSTEM'];

/** userIds: one id or a list (duplicates and nulls are dropped). */
async function notify(conn, userIds, { category, title, body = null, link = null, createdAt = null }) {
  const ids = [...new Set([].concat(userIds).filter((id) => Number.isInteger(id) && id > 0))];
  if (!ids.length) return 0;
  if (!CATEGORIES.includes(category)) throw new Error(`Unknown notification category ${category}`);
  const rows = ids.map((id) => [id, category, String(title).slice(0, 150), body ? String(body).slice(0, 500) : null, link, createdAt || new Date()]);
  await conn.query('INSERT INTO notifications (userId, category, title, body, link, createdAt) VALUES ?', [rows]);
  return ids.length;
}

module.exports = { notify, CATEGORIES };

/** "New NAV" for everyone watching a fund. Skips people who still have an unread NAV note for it. */
async function notifyWatchers(conn, fundId, fundName, summary) {
  if (!summary || !summary.latestNav) return 0;
  const link = `/funds/${fundId}`;
  const [rows] = await conn.query(
    `SELECT w.userId FROM fundWatchlists w
      WHERE w.fundId = ? AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.userId = w.userId AND n.link = ? AND n.category = 'NAV' AND n.readAt IS NULL)`,
    [fundId, link],
  );
  return notify(conn, rows.map((r) => r.userId), {
    category: 'NAV',
    title: `New NAV for ${fundName}`,
    body: `Tk ${Number(summary.latestNav).toFixed(2)} on ${summary.latestNavDate}. On your watchlist.`,
    link,
  });
}

module.exports.notifyWatchers = notifyWatchers;
