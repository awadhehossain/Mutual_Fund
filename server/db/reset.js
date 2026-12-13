/**
 * Drops every table, runs the migrations again and reloads the fund data and demo accounts.
 * Refuses to run unless NODE_ENV is development or test.
 */
const env = require('../src/config/env');
const { pool } = require('../src/config/db');
const { connect, runMigrations, dropAll } = require('./migrate');
const { seedAll } = require('./seed');
const { explainDbError } = require('../src/utils/dbErrors');

async function main() {
  if (!['development', 'test'].includes(env.nodeEnv)) {
    console.error(`Refusing to reset: NODE_ENV is "${env.nodeEnv}". Reset only runs in development or test.`);
    process.exitCode = 1;
    return;
  }
  let conn;
  try {
    conn = await connect();
    console.log(`Resetting database ${env.db.database} ...`);
    await dropAll(conn);
    await runMigrations(conn);
    await seedAll(conn);
    console.log('Reset complete.');
  } catch (err) {
    console.error(`Reset failed: ${err.code || ''} ${err.message}`);
    const hint = explainDbError(err);
    if (hint) console.error(`Hint: ${hint}`);
    process.exitCode = 1;
  } finally {
    if (conn) await conn.end();
    await pool.end();
  }
}

main();
