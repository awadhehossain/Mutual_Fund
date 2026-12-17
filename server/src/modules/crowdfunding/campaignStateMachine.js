/**
 * The campaign state machine: the ONLY place that decides which status changes are allowed.
 * Every change goes through transition() in campaign.service.js, which looks the move up here.
 * A move that isn't in the table is answered with 409 INVALID_TRANSITION.
 *
 * who:  OWNER  = the organizer who owns the campaign
 *       ADMIN  = a platform administrator
 *       SYSTEM = the scheduled job (deadline, start date) or the contribution that reaches the target
 */
const STATUSES = [
  'DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'OPEN',
  'FUNDED', 'UNSUCCESSFUL', 'COMPLETED', 'SUSPENDED', 'REJECTED', 'CANCELLED',
];

// Listed on the public discovery page. APPROVED shows as "opens on <start date>".
const DISCOVERY_STATUSES = ['APPROVED', 'OPEN', 'FUNDED', 'UNSUCCESSFUL', 'COMPLETED'];
// Anyone can open these by link. A suspended campaign stays visible with a notice, and so does a
// cancelled one that had opened (people who contributed can still see what happened).
// Everything else (drafts, review states, rejected) is seen only by the owner and administrators.
const isPubliclyVisible = (k) =>
  DISCOVERY_STATUSES.includes(k.status) || k.status === 'SUSPENDED' || (k.status === 'CANCELLED' && Boolean(k.openedAt));
// The organizer may edit details and documents only in these states.
const EDITABLE_STATUSES = ['DRAFT', 'CHANGES_REQUESTED'];
// Updates can be posted once a campaign has been approved.
const UPDATABLE_STATUSES = ['APPROVED', 'OPEN', 'FUNDED', 'UNSUCCESSFUL', 'COMPLETED'];

const TRANSITIONS = [
  { from: 'DRAFT', to: 'SUBMITTED', who: ['OWNER'], requires: 'READY_FOR_REVIEW' },
  { from: 'SUBMITTED', to: 'UNDER_REVIEW', who: ['ADMIN'] },
  { from: 'UNDER_REVIEW', to: 'APPROVED', who: ['ADMIN'] },
  { from: 'UNDER_REVIEW', to: 'CHANGES_REQUESTED', who: ['ADMIN'], comment: true },
  { from: 'UNDER_REVIEW', to: 'REJECTED', who: ['ADMIN'], comment: true },
  { from: 'CHANGES_REQUESTED', to: 'SUBMITTED', who: ['OWNER'], requires: 'READY_FOR_REVIEW' },
  { from: 'APPROVED', to: 'OPEN', who: ['ADMIN', 'SYSTEM'] },
  { from: 'OPEN', to: 'FUNDED', who: ['SYSTEM'] },
  { from: 'OPEN', to: 'UNSUCCESSFUL', who: ['SYSTEM'] },
  { from: 'OPEN', to: 'SUSPENDED', who: ['ADMIN'], comment: true },
  { from: 'SUSPENDED', to: 'OPEN', who: ['ADMIN'] },
  { from: 'SUSPENDED', to: 'CANCELLED', who: ['ADMIN'], comment: true },
  { from: 'FUNDED', to: 'COMPLETED', who: ['ADMIN'], requires: 'FINAL_MILESTONE' },
  { from: 'DRAFT', to: 'CANCELLED', who: ['OWNER', 'ADMIN'] },
  { from: 'SUBMITTED', to: 'CANCELLED', who: ['OWNER', 'ADMIN'] },
  { from: 'CHANGES_REQUESTED', to: 'CANCELLED', who: ['OWNER', 'ADMIN'] },
  { from: 'APPROVED', to: 'CANCELLED', who: ['OWNER', 'ADMIN'] },
];

const findTransition = (from, to) => TRANSITIONS.find((t) => t.from === from && t.to === to) || null;

/** Moves this actor kind may make from a status (for showing buttons). */
const allowedMoves = (from, actorKinds) =>
  TRANSITIONS.filter((t) => t.from === from && t.who.some((w) => actorKinds.includes(w))).map((t) => ({
    to: t.to,
    commentRequired: Boolean(t.comment),
    requires: t.requires || null,
  }));

/**
 * Checks one move. Returns { ok: true, transition } or { ok: false, status, code, message }.
 * actorKinds: the kinds this user counts as for this campaign, e.g. ['OWNER'] or ['ADMIN'].
 */
function checkTransition(from, to, actorKinds, comment) {
  if (!STATUSES.includes(to)) return { ok: false, status: 400, code: 'UNKNOWN_STATUS', message: `"${to}" is not a campaign status.` };
  const t = findTransition(from, to);
  if (!t) return { ok: false, status: 409, code: 'INVALID_TRANSITION', message: `A campaign can't go from ${from} to ${to}.` };
  if (!t.who.some((w) => actorKinds.includes(w))) {
    return { ok: false, status: 403, code: 'TRANSITION_NOT_ALLOWED', message: `Only ${t.who.join(' or ').toLowerCase()} can move a campaign from ${from} to ${to}.` };
  }
  if (t.comment && !(comment && comment.trim().length >= 3)) {
    return { ok: false, status: 400, code: 'COMMENT_REQUIRED', message: 'Write a short reason; the organizer will see it.' };
  }
  return { ok: true, transition: t };
}

module.exports = { STATUSES, DISCOVERY_STATUSES, isPubliclyVisible, EDITABLE_STATUSES, UPDATABLE_STATUSES, TRANSITIONS, findTransition, allowedMoves, checkTransition };
