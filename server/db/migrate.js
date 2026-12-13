/**
 * Runs the .sql files in db/migrations in name order, once each.
 * Applied files are recorded in the `migrations` table.
 *   npm run db:migrate          -> uses .env      (fundbridge)
 *   npm run db:migrate:test     -> uses .env.test (fundbridge_test)
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const env = require('../src/config/env');
const { explainDbError } = require('../src/utils/dbErrors');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

function connect() {
  return mysql.createConnection({
    ...env.db,
    multipleStatements: true,
    charset: 'UTF8MB4_UNICODE_CI',
    dateStrings: true,
    decimalNumbers: false,
    timezone: 'Z',
  }).then(async (conn) => {
    await conn.query("SET time_zone = '+00:00'"); // all DATETIME values are UTC
    return conn;
  });
}

async function runMigrations(conn, { log = console.log } = {}) {
  await conn.query(`CREATE TABLE IF NOT EXISTS migrations (
      name VARCHAR(255) NOT NULL PRIMARY KEY,
      appliedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  const [rows] = await conn.query('SELECT name FROM migrations');
  const applied = new Set(rows.map((r) => r.name));
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  let count = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    await conn.query(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
    await conn.query('INSERT INTO migrations (name) VALUES (?)', [file]);
    log(`  applied ${file}`);
    count += 1;
  }
  return count;
}

/** Drops every table in the app database (used by db:reset only). */
async function dropAll(conn) {
  const [tables] = await conn.query(
    "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'",
  );
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const { name } of tables) await conn.query(`DROP TABLE IF EXISTS \`${name}\``);
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');
}

async function main() {
  let conn;
  try {
    conn = await connect();
    const [[{ version }]] = await conn.query('SELECT VERSION() AS version');
    console.log(`Migrating ${env.db.database} (server ${version})`);
    const n = await runMigrations(conn);
    console.log(n ? `Done: ${n} migration(s) applied.` : 'Nothing to do: database is up to date.');
  } catch (err) {
    console.error(`Migration failed: ${err.code || ''} ${err.message}`);
    const hint = explainDbError(err);
    if (hint) console.error(`Hint: ${hint}`);
    process.exitCode = 1;
  } finally {
    if (conn) await conn.end();
  }
}

if (require.main === module) main();

module.exports = { connect, runMigrations, dropAll };
