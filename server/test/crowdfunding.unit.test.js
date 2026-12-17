// Unit tests for the campaign transition table and the contribution limits. No database needed.
// Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const sm = require('../src/modules/crowdfunding/campaignStateMachine');
const { contributionProblem, reachesTarget } = require('../src/modules/crowdfunding/contributionRules');

// The table from the project brief, written out a second time on purpose: if someone edits the
// code table by mistake, this copy disagrees and the test fails.
const EXPECTED = {
  'DRAFT>SUBMITTED': ['OWNER'],
  'SUBMITTED>UNDER_REVIEW': ['ADMIN'],
  'UNDER_REVIEW>APPROVED': ['ADMIN'],
  'UNDER_REVIEW>CHANGES_REQUESTED': ['ADMIN'],
  'UNDER_REVIEW>REJECTED': ['ADMIN'],
  'CHANGES_REQUESTED>SUBMITTED': ['OWNER'],
  'APPROVED>OPEN': ['ADMIN', 'SYSTEM'],
  'OPEN>FUNDED': ['SYSTEM'],
  'OPEN>UNSUCCESSFUL': ['SYSTEM'],
  'OPEN>SUSPENDED': ['ADMIN'],
  'SUSPENDED>OPEN': ['ADMIN'],
  'SUSPENDED>CANCELLED': ['ADMIN'],
  'FUNDED>COMPLETED': ['ADMIN'],
  'DRAFT>CANCELLED': ['OWNER', 'ADMIN'],
  'SUBMITTED>CANCELLED': ['OWNER', 'ADMIN'],
  'CHANGES_REQUESTED>CANCELLED': ['OWNER', 'ADMIN'],
  'APPROVED>CANCELLED': ['OWNER', 'ADMIN'],
};
const NEEDS_COMMENT = ['UNDER_REVIEW>CHANGES_REQUESTED', 'UNDER_REVIEW>REJECTED', 'OPEN>SUSPENDED', 'SUSPENDED>CANCELLED'];
const KINDS = ['OWNER', 'ADMIN', 'SYSTEM'];

test('the code table has exactly the expected moves', () => {
  const actual = Object.fromEntries(sm.TRANSITIONS.map((t) => [`${t.from}>${t.to}`, [...t.who].sort()]));
  const expected = Object.fromEntries(Object.entries(EXPECTED).map(([k, v]) => [k, [...v].sort()]));
  assert.deepEqual(actual, expected);
});

test('every status pair and every actor gets the right answer', () => {
  let checked = 0;
  for (const from of sm.STATUSES) {
    for (const to of sm.STATUSES) {
      for (const kind of KINDS) {
        const key = `${from}>${to}`;
        const r = sm.checkTransition(from, to, [kind], 'A clear reason');
        if (!EXPECTED[key]) {
          assert.equal(r.ok, false, key);
          assert.equal(r.status, 409, key);
          assert.equal(r.code, 'INVALID_TRANSITION', key);
        } else if (!EXPECTED[key].includes(kind)) {
          assert.equal(r.status, 403, `${key} by ${kind}`);
          assert.equal(r.code, 'TRANSITION_NOT_ALLOWED', `${key} by ${kind}`);
        } else {
          assert.equal(r.ok, true, `${key} by ${kind}`);
        }
        checked += 1;
      }
    }
  }
  assert.equal(checked, 12 * 12 * 3);
});

test('reasons are required where the brief asks for them', () => {
  for (const key of NEEDS_COMMENT) {
    const [from, to] = key.split('>');
    const kind = EXPECTED[key][0];
    assert.equal(sm.checkTransition(from, to, [kind]).code, 'COMMENT_REQUIRED', key);
    assert.equal(sm.checkTransition(from, to, [kind], '  ').code, 'COMMENT_REQUIRED', key);
    assert.equal(sm.checkTransition(from, to, [kind], 'Missing licence').ok, true, key);
  }
  assert.equal(sm.checkTransition('UNDER_REVIEW', 'APPROVED', ['ADMIN']).ok, true);
});

test('unknown status is a 400, not a 409', () => {
  assert.equal(sm.checkTransition('DRAFT', 'PAUSED', ['OWNER']).status, 400);
});

test('allowedMoves lists the buttons for each actor', () => {
  assert.deepEqual(sm.allowedMoves('UNDER_REVIEW', ['ADMIN']).map((m) => m.to).sort(), ['APPROVED', 'CHANGES_REQUESTED', 'REJECTED']);
  assert.deepEqual(sm.allowedMoves('UNDER_REVIEW', ['OWNER']), []);
  assert.deepEqual(sm.allowedMoves('DRAFT', ['OWNER']).map((m) => m.to).sort(), ['CANCELLED', 'SUBMITTED']);
  assert.deepEqual(sm.allowedMoves('OPEN', ['ADMIN']).map((m) => m.to), ['SUSPENDED']);
});

test('public visibility', () => {
  assert.equal(sm.isPubliclyVisible({ status: 'DRAFT' }), false);
  assert.equal(sm.isPubliclyVisible({ status: 'UNDER_REVIEW' }), false);
  assert.equal(sm.isPubliclyVisible({ status: 'REJECTED' }), false);
  assert.equal(sm.isPubliclyVisible({ status: 'APPROVED' }), true);
  assert.equal(sm.isPubliclyVisible({ status: 'SUSPENDED' }), true);
  assert.equal(sm.isPubliclyVisible({ status: 'CANCELLED', openedAt: null }), false);
  assert.equal(sm.isPubliclyVisible({ status: 'CANCELLED', openedAt: '2026-12-01 10:00:00' }), true);
});

// ---------- contribution limits (paisa) ----------
const LIMITS = { minContributionBdt: 1000, maxContributionBdt: 100000, perInvestorCapBdt: 200000, allowOverfunding: false };
const tk = (n) => Math.round(n * 100);
const base = { limits: LIMITS, raised: tk(0), target: tk(500000), investorTotal: 0 };
const code = (over) => (contributionProblem({ ...base, ...over }) || { code: null }).code;

test('minimum and maximum per contribution', () => {
  assert.equal(code({ amount: tk(999.99) }), 'AMOUNT_TOO_SMALL');
  assert.equal(code({ amount: tk(1000) }), null);
  assert.equal(code({ amount: tk(100000) }), null);
  assert.equal(code({ amount: tk(100000.01) }), 'AMOUNT_TOO_LARGE');
});

test('cannot go past the target unless over-funding is on', () => {
  assert.equal(code({ amount: tk(5000), raised: tk(496000) }), 'EXCEEDS_REMAINING');
  assert.equal(code({ amount: tk(4000), raised: tk(496000) }), null);
  assert.equal(code({ amount: tk(5000), raised: tk(496000), limits: { ...LIMITS, allowOverfunding: true } }), null);
  assert.match(contributionProblem({ ...base, amount: tk(5000), raised: tk(496000) }).message, /Tk 4,000/);
});

test('per-investor cap counts what the investor already gave', () => {
  assert.equal(code({ amount: tk(100000), investorTotal: tk(100000) }), null);
  assert.equal(code({ amount: tk(1000), investorTotal: tk(200000) }), 'INVESTOR_CAP_REACHED');
  assert.equal(code({ amount: tk(60000), investorTotal: tk(150000) }), 'INVESTOR_CAP_REACHED');
  assert.equal(code({ amount: tk(60000), investorTotal: tk(150000), limits: { ...LIMITS, perInvestorCapBdt: null } }), null);
});

test('paisa arithmetic has no rounding drift', () => {
  // 0.1 + 0.2 style sums: three contributions of Tk 3333.33 + one of Tk 0.01 short of 10000.
  assert.equal(reachesTarget({ amount: tk(3333.34), raised: tk(3333.33) * 2, target: tk(10000) }), true);
  assert.equal(reachesTarget({ amount: tk(3333.33), raised: tk(3333.33) * 2, target: tk(10000) }), false);
});
