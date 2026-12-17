/**
 * Loads REAL, sourced data for selected Bangladeshi mutual funds from db/seed/bd-mutual-funds.json.
 * Nothing is generated or estimated: every NAV row comes from a cited DSE disclosure, a BASL weekly review
 * or the asset manager's own website. Facts the sources don't give stay NULL ("Not available" in the app).
 *
 *   npm run db:seed     (clears funds, navHistory and fundDocuments first; development only)
 */
const fs = require('fs/promises');
const path = require('path');

const env = require('../../src/config/env');
const { pool } = require('../../src/config/db');
const { refreshFundSummary } = require('../../src/modules/funds/fund.service');
const { explainDbError } = require('../../src/utils/dbErrors');

const DATA_FILE = path.join(__dirname, 'bd-mutual-funds.json');

const fmtDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Short, human-readable source label stored on each NAV row (full URLs stay in the JSON file). */
function navSourceLabel(src, navDate) {
  if (src.publisher.startsWith('Dhaka Stock Exchange')) return `DSE Daily NAV disclosure, ${fmtDate(navDate)}`;
  if (src.publisher.startsWith('Bank Asia Securities')) return `BASL Weekly Mutual Fund Review, ${fmtDate(navDate)}`;
  return `${src.publisher}, NAV page, ${fmtDate(navDate)}`;
}

function describe(f) {
  const parts = [];
  if (f.fundType === 'CLOSED_END') {
    parts.push(`Closed-end mutual fund listed on the Dhaka Stock Exchange under the trading code ${f.tradingCode}, managed by ${f.assetManagerFullName || f.assetManager}.`);
  } else {
    parts.push(`Open-end mutual fund managed by ${f.assetManagerFullName || f.assetManager}. Units are bought from and sold back to the asset manager.`);
  }
  if (f.sponsor) parts.push(`Sponsor: ${f.sponsor}.`);
  if (f.trustee) parts.push(`Trustee: ${f.trustee}.`);
  if (f.tenure) parts.push(`Tenure: ${f.tenure}.`);
  return parts.join(' ');
}

async function clearData(conn) {
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of ['fundWatchlists', 'fundDividends', 'navSubmissions', 'fundDocuments', 'navHistory', 'funds', 'amcProfiles']) {
    await conn.query(`TRUNCATE TABLE ${table}`);
  }
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  await fs.mkdir(env.uploadDir, { recursive: true });
  for (const f of await fs.readdir(env.uploadDir)) {
    if (f.endsWith('.pdf')) await fs.rm(path.join(env.uploadDir, f), { force: true });
  }
}

async function seed(conn, { log = console.log } = {}) {
  const data = JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
  await clearData(conn);

  for (const f of data.funds) {
    const withAssets = [...f.navHistory].reverse().find((r) => r.netAssetsAtMarketBdt);
    const [res] = await conn.query(
      `INSERT INTO funds (name, tradingCode, amcName, category, fundType, riskLevel, inceptionDate, currency, faceValue,
         aumBdt, aumAsOf, expenseRatioPct, minInvestmentBdt, benchmarkName, objective, description, riskDisclosure,
         status, dataProvenance, sourceNote)
       VALUES (?, ?, ?, ?, ?, NULL, NULL, 'BDT', ?, ?, ?, NULL, ?, NULL, ?, ?, NULL, 'PUBLISHED', 'SOURCED', ?)`,
      [
        f.name, f.tradingCode, f.assetManager, f.category, f.fundType, f.faceValueBdt,
        withAssets ? withAssets.netAssetsAtMarketBdt : null, withAssets ? withAssets.navDate : null,
        f.minInvestmentBdt, f.objective, describe(f),
        f.fundType === 'CLOSED_END'
          ? 'NAV: DSE Daily NAV disclosures and BASL weekly reviews. Fund facts: DSE and the asset manager.'
          : `NAV and fund facts: ${data.sources[f.navHistory[0].source].publisher} website.`,
      ],
    );
    const fundId = res.insertId;
    await conn.query(
      'INSERT INTO navHistory (fundId, navDate, navValue, navAtCost, source, dataProvenance) VALUES ?',
      [f.navHistory.map((r) => [fundId, r.navDate, r.navAtMarket, r.navAtCost, navSourceLabel(data.sources[r.source], r.navDate), 'SOURCED'])],
    );
    for (const d of f.dividends || []) {
      const src = data.sources[d.source];
      await conn.query(
        `INSERT INTO fundDividends (fundId, financialYear, ratePct, kind, note, source, sourceUrl, dataProvenance)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'SOURCED')`,
        [fundId, d.financialYear, d.ratePct, d.kind, d.note, src.title, src.url],
      );
    }
    await refreshFundSummary(conn, fundId);
    log(`  ${String(fundId).padStart(2)}  ${(f.tradingCode || 'open-end').padEnd(11)} ${f.name}  (${f.navHistory.length} NAV rows)`);
  }

  // One profile per asset manager, with the full name and website only where a source gives them.
  const amcs = new Map();
  for (const f of data.funds) {
    const a = amcs.get(f.assetManager) || { fullName: null, website: null, sources: new Set() };
    a.fullName = a.fullName || f.assetManagerFullName || null;
    a.website = a.website || f.assetManagerWebsite || null;
    if (f.assetManagerSource) a.sources.add(data.sources[f.assetManagerSource].publisher);
    amcs.set(f.assetManager, a);
  }
  for (const [name, a] of amcs) {
    await conn.query('INSERT INTO amcProfiles (name, fullName, website, sourceNote) VALUES (?, ?, ?, ?)', [
      name,
      a.fullName,
      a.website,
      a.sources.size ? `Name as given by: ${[...a.sources].join('; ')}` : null,
    ]);
  }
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
    console.log(`Loading sourced fund data into ${env.db.database} ...`);
    await seed(conn);
    console.log('Seed complete. Sources are listed in db/seed/bd-mutual-funds.json.');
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

module.exports = { seed, DATA_FILE };
