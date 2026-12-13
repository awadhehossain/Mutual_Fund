const bcrypt = require('bcryptjs');

// bcrypt with cost 12 (about 250 ms per hash): slow enough to make guessing expensive,
// fast enough for a sign-in.
const COST = 12;

const hashPassword = (plain) => bcrypt.hash(plain, COST);
const verifyPassword = (plain, hash) => bcrypt.compare(plain, hash);

// Compared against when the email doesn't exist, so a wrong email takes as long as a
// wrong password and response times don't reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-0', COST);

/** Returns a list of problems; empty means the password is acceptable. */
function passwordProblems(plain, { email, fullName } = {}) {
  const problems = [];
  if (plain.length < 8) problems.push('Use at least 8 characters.');
  if (plain.length > 72) problems.push('Use at most 72 characters.'); // bcrypt reads only the first 72 bytes
  if (!/[A-Za-z]/.test(plain) || !/\d/.test(plain)) problems.push('Use at least one letter and one number.');
  const lower = plain.toLowerCase();
  if (email && lower.includes(email.split('@')[0].toLowerCase())) problems.push('Don’t include your email name.');
  if (fullName && fullName.trim().length >= 3 && lower.includes(fullName.trim().split(/\s+/)[0].toLowerCase()) && fullName.trim().split(/\s+/)[0].length >= 3) {
    problems.push('Don’t include your name.');
  }
  return problems;
}

module.exports = { hashPassword, verifyPassword, passwordProblems, DUMMY_HASH };
