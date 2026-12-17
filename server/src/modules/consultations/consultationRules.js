/**
 * Consultation booking states, in one table (unit-tested like the campaign table).
 *   REQUESTED -> CONFIRMED | DECLINED   the expert, before the start time (a reason to decline)
 *   REQUESTED | CONFIRMED -> CANCELLED  the investor or the expert, before the start time
 *                                       (the expert must give a reason)
 *   CONFIRMED -> COMPLETED              the expert, once the start time has passed
 *   REQUESTED -> EXPIRED                the system, when the start time passes without an answer
 */
const STATUSES = ['REQUESTED', 'CONFIRMED', 'DECLINED', 'CANCELLED', 'COMPLETED', 'EXPIRED'];
const MIN_LEAD_HOURS = 2; // book at least 2 hours ahead
const MAX_ACTIVE_PER_INVESTOR = 3;
const ACTIVE = ['REQUESTED', 'CONFIRMED'];

const TRANSITIONS = [
  { from: 'REQUESTED', to: 'CONFIRMED', who: ['EXPERT'], when: 'BEFORE_START' },
  { from: 'REQUESTED', to: 'DECLINED', who: ['EXPERT'], when: 'BEFORE_START', reason: ['EXPERT'] },
  { from: 'REQUESTED', to: 'CANCELLED', who: ['INVESTOR', 'EXPERT'], when: 'BEFORE_START', reason: ['EXPERT'] },
  { from: 'CONFIRMED', to: 'CANCELLED', who: ['INVESTOR', 'EXPERT'], when: 'BEFORE_START', reason: ['EXPERT'] },
  { from: 'CONFIRMED', to: 'COMPLETED', who: ['EXPERT'], when: 'AFTER_START' },
  { from: 'REQUESTED', to: 'EXPIRED', who: ['SYSTEM'], when: 'AFTER_START' },
];

/** Returns { ok: true, transition } or { ok: false, status, code, message }. */
function checkBookingMove(from, to, who, { startsAt, now = new Date(), reason = null } = {}) {
  const t = TRANSITIONS.find((x) => x.from === from && x.to === to);
  if (!t) return { ok: false, status: 409, code: 'INVALID_TRANSITION', message: `A consultation can't go from ${from} to ${to}.` };
  if (!t.who.includes(who)) return { ok: false, status: 403, code: 'TRANSITION_NOT_ALLOWED', message: `Only the ${t.who.map((w) => w.toLowerCase()).join(' or ')} can do this.` };
  const started = new Date(startsAt) <= now;
  if (t.when === 'BEFORE_START' && started) return { ok: false, status: 409, code: 'ALREADY_STARTED', message: 'The consultation time has already started.' };
  if (t.when === 'AFTER_START' && !started) return { ok: false, status: 409, code: 'NOT_STARTED_YET', message: 'This can only be done after the start time.' };
  if (t.reason && t.reason.includes(who) && !(reason && reason.trim().length >= 5)) {
    return { ok: false, status: 400, code: 'REASON_REQUIRED', message: 'Give the investor a short reason (at least 5 characters).' };
  }
  return { ok: true, transition: t };
}

/** Messages can be sent while the consultation is live or just finished. */
const canMessage = (status) => ['REQUESTED', 'CONFIRMED', 'COMPLETED'].includes(status);

module.exports = { STATUSES, ACTIVE, TRANSITIONS, MIN_LEAD_HOURS, MAX_ACTIVE_PER_INVESTOR, checkBookingMove, canMessage };
