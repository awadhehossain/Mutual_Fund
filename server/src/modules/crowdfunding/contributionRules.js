/**
 * Rules for one simulated contribution, as a pure function so they can be unit-tested.
 * All money values are in paisa (whole numbers): Tk 1 = 100 paisa.
 * Returns null when the contribution is allowed, otherwise { code, message, fieldMessage }.
 */
const tk = (p) => (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

function contributionProblem({ amount, limits, raised, target, investorTotal }) {
  const min = Math.round(limits.minContributionBdt * 100);
  const max = Math.round(limits.maxContributionBdt * 100);
  if (amount < min) return { code: 'AMOUNT_TOO_SMALL', message: `The smallest contribution is Tk ${tk(min)}.`, fieldMessage: `At least Tk ${tk(min)}.` };
  if (amount > max) return { code: 'AMOUNT_TOO_LARGE', message: `The largest single contribution is Tk ${tk(max)}.`, fieldMessage: `At most Tk ${tk(max)}.` };
  const remaining = target - raised;
  if (!limits.allowOverfunding && amount > remaining) {
    return { code: 'EXCEEDS_REMAINING', message: `Only Tk ${tk(Math.max(0, remaining))} is left to reach the target.`, fieldMessage: `At most Tk ${tk(Math.max(0, remaining))}.` };
  }
  if (limits.perInvestorCapBdt !== null && limits.perInvestorCapBdt !== undefined) {
    const cap = Math.round(limits.perInvestorCapBdt * 100);
    if (investorTotal + amount > cap) {
      const left = Math.max(0, cap - investorTotal);
      return {
        code: 'INVESTOR_CAP_REACHED',
        message: `One investor can put at most Tk ${tk(cap)} into a campaign. You can add Tk ${tk(left)} more.`,
        fieldMessage: `At most Tk ${tk(left)}.`,
      };
    }
  }
  return null;
}

/** True when this contribution makes the campaign reach its target. */
const reachesTarget = ({ amount, raised, target }) => raised + amount >= target;

module.exports = { contributionProblem, reachesTarget };
