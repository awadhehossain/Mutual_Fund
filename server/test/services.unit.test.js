// Unit tests for the complaint and consultation transition tables. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../src/modules/complaints/complaintRules');
const b = require('../src/modules/consultations/consultationRules');

// ---------- complaints ----------
const COMPLAINT_EXPECTED = {
  'OPEN>IN_PROGRESS': 'ADMIN',
  'OPEN>RESOLVED': 'ADMIN',
  'IN_PROGRESS>RESOLVED': 'ADMIN',
  'OPEN>WITHDRAWN': 'OWNER',
  'IN_PROGRESS>WITHDRAWN': 'OWNER',
  'RESOLVED>IN_PROGRESS': 'OWNER',
};

test('complaint table: every status pair for owner and administrator', () => {
  let checked = 0;
  for (const from of c.STATUSES) {
    for (const to of c.STATUSES) {
      for (const who of ['OWNER', 'ADMIN']) {
        const key = `${from}>${to}`;
        const r = c.checkComplaintMove(from, to, who, 'A long enough text', { resolvedAt: new Date() });
        if (!COMPLAINT_EXPECTED[key]) assert.equal(r.code, 'INVALID_TRANSITION', key);
        else if (COMPLAINT_EXPECTED[key] !== who) assert.equal(r.code, 'TRANSITION_NOT_ALLOWED', `${key} by ${who}`);
        else assert.equal(r.ok, true, `${key} by ${who}`);
        checked += 1;
      }
    }
  }
  assert.equal(checked, 4 * 4 * 2);
});

test('complaint: resolution and reopen reason are required; reopen only within 14 days', () => {
  assert.equal(c.checkComplaintMove('IN_PROGRESS', 'RESOLVED', 'ADMIN', '').code, 'TEXT_REQUIRED');
  assert.equal(c.checkComplaintMove('RESOLVED', 'IN_PROGRESS', 'OWNER', 'no').code, 'TEXT_REQUIRED');
  const now = new Date('2026-12-17T10:00:00Z');
  assert.equal(c.checkComplaintMove('RESOLVED', 'IN_PROGRESS', 'OWNER', 'Still wrong', { resolvedAt: new Date('2026-12-04T10:00:00Z'), now }).ok, true); // 13 days
  assert.equal(c.checkComplaintMove('RESOLVED', 'IN_PROGRESS', 'OWNER', 'Still wrong', { resolvedAt: new Date('2026-12-02T09:00:00Z'), now }).code, 'REOPEN_PERIOD_OVER'); // 15 days
  assert.equal(c.canComment('OPEN'), true);
  assert.equal(c.canComment('RESOLVED'), false);
  assert.equal(c.canComment('WITHDRAWN'), false);
});

// ---------- consultations ----------
const BOOKING_EXPECTED = {
  'REQUESTED>CONFIRMED': ['EXPERT'],
  'REQUESTED>DECLINED': ['EXPERT'],
  'REQUESTED>CANCELLED': ['INVESTOR', 'EXPERT'],
  'CONFIRMED>CANCELLED': ['INVESTOR', 'EXPERT'],
  'CONFIRMED>COMPLETED': ['EXPERT'],
  'REQUESTED>EXPIRED': ['SYSTEM'],
};
const AFTER_START = ['CONFIRMED>COMPLETED', 'REQUESTED>EXPIRED'];

test('booking table: every status pair for investor, expert and system', () => {
  const now = new Date('2026-12-17T10:00:00Z');
  const before = new Date('2026-12-18T10:00:00Z'); // tomorrow
  const after = new Date('2026-12-16T10:00:00Z'); // yesterday
  let checked = 0;
  for (const from of b.STATUSES) {
    for (const to of b.STATUSES) {
      for (const who of ['INVESTOR', 'EXPERT', 'SYSTEM']) {
        const key = `${from}>${to}`;
        const startsAt = AFTER_START.includes(key) ? after : before;
        const r = b.checkBookingMove(from, to, who, { startsAt, now, reason: 'A clear reason' });
        if (!BOOKING_EXPECTED[key]) assert.equal(r.code, 'INVALID_TRANSITION', key);
        else if (!BOOKING_EXPECTED[key].includes(who)) assert.equal(r.code, 'TRANSITION_NOT_ALLOWED', `${key} by ${who}`);
        else assert.equal(r.ok, true, `${key} by ${who}`);
        checked += 1;
      }
    }
  }
  assert.equal(checked, 6 * 6 * 3);
});

test('booking: timing and reasons', () => {
  const now = new Date('2026-12-17T10:00:00Z');
  const future = new Date('2026-12-17T12:00:00Z');
  const past = new Date('2026-12-17T09:59:00Z');
  // confirm, decline and cancel only before the start; complete only after it
  assert.equal(b.checkBookingMove('REQUESTED', 'CONFIRMED', 'EXPERT', { startsAt: past, now }).code, 'ALREADY_STARTED');
  assert.equal(b.checkBookingMove('CONFIRMED', 'CANCELLED', 'INVESTOR', { startsAt: past, now }).code, 'ALREADY_STARTED');
  assert.equal(b.checkBookingMove('CONFIRMED', 'COMPLETED', 'EXPERT', { startsAt: future, now }).code, 'NOT_STARTED_YET');
  assert.equal(b.checkBookingMove('CONFIRMED', 'COMPLETED', 'EXPERT', { startsAt: past, now }).ok, true);
  // the expert must give a reason to decline or cancel; the investor need not
  assert.equal(b.checkBookingMove('REQUESTED', 'DECLINED', 'EXPERT', { startsAt: future, now }).code, 'REASON_REQUIRED');
  assert.equal(b.checkBookingMove('CONFIRMED', 'CANCELLED', 'EXPERT', { startsAt: future, now, reason: 'ill' }).code, 'REASON_REQUIRED');
  assert.equal(b.checkBookingMove('CONFIRMED', 'CANCELLED', 'INVESTOR', { startsAt: future, now }).ok, true);
  assert.equal(b.canMessage('CONFIRMED'), true);
  assert.equal(b.canMessage('DECLINED'), false);
});
