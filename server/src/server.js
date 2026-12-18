const env = require('./config/env');
const { pool } = require('./config/db');
const { createApp } = require('./app');
const { explainDbError } = require('./utils/dbErrors');
const { runScheduledJobs } = require('./modules/crowdfunding/campaign.service');
const { runConsultationJobs } = require('./modules/consultations/consultation.service');
const aiIndexer = require('./modules/assistant/indexer');

// Opens approved campaigns on their start date and settles campaigns after their deadline.
const SCHEDULE_EVERY_MS = 5 * 60 * 1000;
async function runSchedule() {
  try {
    const r = await runScheduledJobs();
    const n = r.opened.length + r.funded.length + r.unsuccessful.length;
    if (n) console.log(`[schedule] campaigns opened ${r.opened.length}, funded ${r.funded.length}, unsuccessful ${r.unsuccessful.length}`);
  } catch (err) {
    console.error(`[schedule] campaign job failed: ${err.message}`);
  }
  try {
    const c = await runConsultationJobs();
    if (c.reminded || c.expired) console.log(`[schedule] consultations reminded ${c.reminded}, expired ${c.expired}`);
  } catch (err) {
    console.error(`[schedule] consultation job failed: ${err.message}`);
  }
  try {
    // Keep the AI service's index in step with the public PDFs. If it is down, try again next time.
    const s = await aiIndexer.sync();
    if (s.indexed || s.removed || s.failed) console.log(`[schedule] AI index: ${s.indexed} added, ${s.removed} removed, ${s.failed} unreadable`);
  } catch (err) {
    console.error(`[schedule] AI index sync failed: ${err.message}`);
  }
}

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
  runSchedule();
  const timer = setInterval(runSchedule, SCHEDULE_EVERY_MS);
  timer.unref();

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
