const env = require('./config/env');
const { pool } = require('./config/db');
const { createApp } = require('./app');
const { explainDbError } = require('./utils/dbErrors');

async function start() {
  try {
    const [[row]] = await pool.query('SELECT VERSION() AS version');
    console.log(`[db] connected to ${env.db.database} on ${env.db.host}:${env.db.port} (server ${row.version})`);
  } catch (err) {
    console.error(`[db] could not connect: ${err.code || err.message}`);
    const hint = explainDbError(err);
    if (hint) console.error(`[hint] ${hint}`);
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[api] FundBridge API on http://localhost:${env.port}${env.apiPrefix}`);
  });

  const shutdown = () => {
    server.close(() => pool.end().finally(() => process.exit(0)));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
