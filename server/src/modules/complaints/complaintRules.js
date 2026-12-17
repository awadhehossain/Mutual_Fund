/**
 * Complaint status changes. One table, like the campaign state machine:
 *   OPEN -> IN_PROGRESS            an administrator takes it (assignment)
 *   OPEN | IN_PROGRESS -> RESOLVED an administrator, with a written resolution
 *   OPEN | IN_PROGRESS -> WITHDRAWN the person who filed it
 *   RESOLVED -> IN_PROGRESS        the person who filed it reopens it, with a reason, within 14 days
 */
const STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'WITHDRAWN'];
const REOPEN_DAYS = 14;

const TRANSITIONS = [
  { from: 'OPEN', to: 'IN_PROGRESS', who: 'ADMIN', event: 'ASSIGNED' },
  { from: 'OPEN', to: 'RESOLVED', who: 'ADMIN', event: 'RESOLVED', text: true },
  { from: 'IN_PROGRESS', to: 'RESOLVED', who: 'ADMIN', event: 'RESOLVED', text: true },
  { from: 'OPEN', to: 'WITHDRAWN', who: 'OWNER', event: 'WITHDRAWN' },
  { from: 'IN_PROGRESS', to: 'WITHDRAWN', who: 'OWNER', event: 'WITHDRAWN' },
  { from: 'RESOLVED', to: 'IN_PROGRESS', who: 'OWNER', event: 'REOPENED', text: true },
];

/** Returns { ok: true, transition } or { ok: false, status, code, message }. */
function checkComplaintMove(from, to, who, text, { resolvedAt = null, now = new Date() } = {}) {
  const t = TRANSITIONS.find((x) => x.from === from && x.to === to);
  if (!t) return { ok: false, status: 409, code: 'INVALID_TRANSITION', message: `A complaint can't go from ${from} to ${to}.` };
  if (t.who !== who) return { ok: false, status: 403, code: 'TRANSITION_NOT_ALLOWED', message: t.who === 'ADMIN' ? 'Only an administrator can do this.' : 'Only the person who filed the complaint can do this.' };
  if (t.text && !(text && text.trim().length >= 5)) return { ok: false, status: 400, code: 'TEXT_REQUIRED', message: t.event === 'RESOLVED' ? 'Write the resolution (at least 5 characters).' : 'Say why you are reopening it (at least 5 characters).' };
  if (t.event === 'REOPENED' && resolvedAt && now - new Date(resolvedAt) > REOPEN_DAYS * 864e5) {
    return { ok: false, status: 409, code: 'REOPEN_PERIOD_OVER', message: `A complaint can be reopened within ${REOPEN_DAYS} days of being resolved. Please file a new one.` };
  }
  return { ok: true, transition: t };
}

/** Comments are allowed while the complaint is still being handled or has just been resolved. */
const canComment = (status) => status === 'OPEN' || status === 'IN_PROGRESS';
const canAttach = canComment;

module.exports = { STATUSES, TRANSITIONS, REOPEN_DAYS, checkComplaintMove, canComment, canAttach };
