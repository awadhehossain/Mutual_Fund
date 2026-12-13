/**
 * Demo accounts, one per role, for development and the viva demo. They are SAMPLE accounts:
 * the names are invented and the passwords are printed in the README, so never load them on a
 * real server. db:seed refuses to run outside development and test.
 */
const { hashPassword } = require('../../src/modules/identity/password');

// One password for every demo account, so it is easy to switch roles in a demo.
const DEMO_PASSWORD = 'Fund@12345';

const DEMO_USERS = [
  { email: 'admin@fundbridge.test', fullName: 'Demo Administrator', password: DEMO_PASSWORD, roles: ['ADMIN'] },
  { email: 'investor@fundbridge.test', fullName: 'Demo Investor', password: DEMO_PASSWORD, roles: ['INVESTOR'] },
  {
    email: 'manager@fundbridge.test',
    fullName: 'Demo Fund Manager',
    password: DEMO_PASSWORD,
    roles: ['FUND_MANAGER'],
    // A sample AMC, so the demo manager never edits a real fund's published data.
    amcName: 'Demo Asset Management (Sample)',
  },
  { email: 'organizer@fundbridge.test', fullName: 'Demo Project Organizer', password: DEMO_PASSWORD, roles: ['ORGANIZER'] },
  { email: 'expert@fundbridge.test', fullName: 'Demo Financial Expert', password: DEMO_PASSWORD, roles: ['EXPERT'] },
];

async function seedUsers(conn, { log = console.log } = {}) {
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of ['passwordResetTokens', 'refreshTokens', 'fundManagerProfiles', 'userRoles', 'users']) {
    await conn.query(`TRUNCATE TABLE ${t}`);
  }
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');

  for (const u of DEMO_USERS) {
    const [res] = await conn.query('INSERT INTO users (email, passwordHash, fullName) VALUES (?, ?, ?)', [
      u.email,
      await hashPassword(u.password),
      u.fullName,
    ]);
    for (const role of u.roles) await conn.query('INSERT INTO userRoles (userId, roleCode) VALUES (?, ?)', [res.insertId, role]);
    if (u.amcName) await conn.query('INSERT INTO fundManagerProfiles (userId, amcName) VALUES (?, ?)', [res.insertId, u.amcName]);
    log(`  ${u.roles.join(', ').padEnd(13)} ${u.email}  /  ${u.password}`);
  }
}

module.exports = { seedUsers, DEMO_USERS, DEMO_PASSWORD };
