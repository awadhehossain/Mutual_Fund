const mysql = require('mysql2/promise');
const env = require('./env');

// One shared connection pool for the whole app.
const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'UTF8MB4_UNICODE_CI',
  // DATE columns come back as 'YYYY-MM-DD' strings, so they never shift a day
  // because of timezone conversion between Node and the database.
  dateStrings: true,
  // DECIMAL columns come back as strings, so NAV values stay exact.
  decimalNumbers: false,
  timezone: 'Z',
});

// Every connection works in UTC, so CURRENT_TIMESTAMP and JS Dates agree.
pool.pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

/**
 * Runs fn(conn) inside a transaction. Commits if fn resolves, rolls back if it throws.
 */
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { pool, withTransaction };
