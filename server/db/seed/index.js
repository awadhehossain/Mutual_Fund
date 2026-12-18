/**
 * npm run db:seed  ->  real fund data (bd-mutual-funds.json) + demo accounts + SAMPLE campaigns
 *                      + SAMPLE requests for the demo investor + SAMPLE services data.
 * Clears those tables first. Development and test only.
 */
const env = require('../../src/config/env');
const { pool } = require('../../src/config/db');
const { explainDbError } = require('../../src/utils/dbErrors');
const { seed: seedFunds } = require('./seed-funds');
const { seedUsers } = require('./seed-users');
const { seedCampaigns } = require('./seed-campaigns');
const { seedPortfolio } = require('./seed-portfolio');
const { seedServices } = require('./seed-services');

async function seedAll(conn) {
  console.log('Funds (sourced data):');
  await seedFunds(conn);
  console.log('Demo accounts (sample, development only):');
  await seedUsers(conn);
  console.log('Crowdfunding campaigns (SAMPLE, invented):');
  await seedCampaigns(conn);
  console.log('Demo investor portfolio (SAMPLE requests, real NAVs):');
  await seedPortfolio(conn);
  console.log('Investor services (SAMPLE expert, consultations, complaints, notifications):');
  await seedServices(conn);
}

async function main() {
  if (!['development', 'test'].includes(env.nodeEnv)) {
    console.error(`Refusing to seed: NODE_ENV is "${env.nodeEnv}".`);
    process.exitCode = 1;
    return;
  }
  const { connect } = require('../migrate'); // eslint-disable-line global-require
  let conn;
  try {
    conn = await connect();
    await seedAll(conn);
    console.log('Seed complete.');
  } catch (err) {
    console.error(`Seed failed: ${err.code || ''} ${err.message}`);
    const hint = explainDbError(err);
    if (hint) console.error(`Hint: ${hint}`);
    process.exitCode = 1;
  } finally {
    if (conn) await conn.end();
    await pool.end();
  }
}

if (require.main === module) main();

module.exports = { seedAll };
