const env = require('../config/env');

/** Team success envelope: { success: true, data, meta? } */
function ok(res, data, meta, status = 200) {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  return res.status(status).json(body);
}

/** Escapes % and _ (and the escape char itself) so user input is matched literally in LIKE. */
function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Today's date as 'YYYY-MM-DD' in the app timezone (Asia/Dhaka by default). */
function todayInAppTimezone(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: env.appTimezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

module.exports = { ok, escapeLike, todayInAppTimezone };
