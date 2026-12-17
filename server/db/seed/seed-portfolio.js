/**
 * SAMPLE requests for the demo investor, so the portfolio page has something to show.
 * They go through the same approval code as the administrator's button (applyInvestment and
 * applyWithdrawal), so units, holdings and ledger rows follow exactly the same rules.
 * The NAVs used are the real, sourced NAVs on or before each request date; the requests are invented.
 */
const crypto = require('crypto');
const { todayInAppTimezone } = require('../../src/utils/http');
const repo = require('../../src/modules/portfolio/portfolio.repository');
const { applyInvestment, applyWithdrawal } = require('../../src/modules/portfolio/request.service');

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

async function seedPortfolio(conn, { log = console.log } = {}) {
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of ['transactionEvents', 'fundHoldings', 'withdrawalRequests', 'investmentRequests']) await conn.query(`TRUNCATE TABLE ${t}`);
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');

  const [[investor]] = await conn.query("SELECT id FROM users WHERE email = 'investor@fundbridge.test'");
  const [[admin]] = await conn.query("SELECT id FROM users WHERE email = 'admin@fundbridge.test'");
  const fundBy = async (where, params = []) => {
    const [[f]] = await conn.query(`SELECT id, name FROM funds WHERE status = 'PUBLISHED' AND ${where} ORDER BY id LIMIT 1`, params);
    return f;
  };
  const growth = await fundBy('tradingCode = ?', ['CAPITECGBF']);
  const fixed = await fundBy('tradingCode = ?', ['FBFIF']);
  const openEnd = await fundBy("fundType = 'OPEN_END'");
  const [[openEnd2]] = await conn.query("SELECT id, name FROM funds WHERE status = 'PUBLISHED' AND fundType = 'OPEN_END' AND id <> ? ORDER BY id LIMIT 1", [openEnd.id]);
  const today = todayInAppTimezone();

  const submit = async (kind, fund, value, date) => {
    const row = { userId: investor.id, fundId: fund.id, requestDate: date, idempotencyKey: crypto.randomUUID(), dataProvenance: 'SAMPLE', createdAt: `${date} 04:00:00` };
    const id = kind === 'INVESTMENT' ? await repo.insertInvestmentRequest(conn, { ...row, amountBdt: value }) : await repo.insertWithdrawalRequest(conn, { ...row, units: value });
    return repo.findRequest(conn, kind, id);
  };
  const approve = async (kind, r, days = 1) => {
    const reviewedAt = `${addDays(r.requestDate, days)} 06:00:00`;
    const out = kind === 'INVESTMENT' ? await applyInvestment(conn, r, { reviewer: admin, reviewedAt }) : await applyWithdrawal(conn, r, { reviewer: admin, reviewedAt });
    log(`  APPROVED ${kind.toLowerCase().padEnd(10)} ${r.fundName}: ${kind === 'INVESTMENT' ? `${out.units} units` : `Tk ${out.amountBdt}`} at NAV ${out.navValue} (${out.navDate})`);
  };

  await approve('INVESTMENT', await submit('INVESTMENT', growth, '50000.00', addDays(today, -300)));
  await approve('INVESTMENT', await submit('INVESTMENT', fixed, '30000.00', addDays(today, -190)));
  await approve('WITHDRAWAL', await submit('WITHDRAWAL', growth, '1500.000000', addDays(today, -90)));
  await approve('INVESTMENT', await submit('INVESTMENT', openEnd, '25000.00', addDays(today, -12)));

  const rejected = await submit('INVESTMENT', fixed, '400000.00', addDays(today, -40));
  await repo.updateRequest(conn, 'INVESTMENT', rejected.id, {
    status: 'REJECTED',
    reviewedBy: admin.id,
    reviewedAt: `${addDays(today, -39)} 06:00:00`,
    reviewNote: 'Sample: the amount is much larger than this investor usually asks for. Please send a smaller request.',
  });
  log(`  REJECTED investment  ${fixed.name}`);
  await submit('INVESTMENT', openEnd2, '15000.00', today);
  log(`  PENDING  investment  ${openEnd2.name}`);
}

module.exports = { seedPortfolio };
