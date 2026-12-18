/** Portfolio report as CSV or PDF. Both say on every page that the figures are simulated. */
const { buildPdf } = require('../../shared/pdf');
const { csvRow, csvDocument } = require('../../shared/csv');
const { summary, history } = require('./portfolio.service');

const NOTICE =
  'All figures are SIMULATED for the FundBridge student project. No money was paid and no units exist. ' +
  'Fund values use the latest published NAV of each fund and are not cash; crowdfunding amounts are simulated contributions. ' +
  'The two sections are kept separate and are not added together. Not investment advice.';

/** "1234567.5" -> "1,234,567.50" without going through floating point. */
function group(decimalString, dp = 2) {
  if (decimalString === null || decimalString === undefined) return '-';
  const [int, frac = ''] = String(decimalString).replace(/^-/, '').split('.');
  const sign = String(decimalString).startsWith('-') ? '-' : '';
  return `${sign}${int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${dp ? `.${frac.padEnd(dp, '0').slice(0, dp)}` : ''}`;
}
const tk = (v) => (v === null || v === undefined ? 'Not available' : `Tk ${group(v)}`);
const pctText = (v) => (v === null || v === undefined ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(2)}%`);
const STATUS = {
  OPEN: 'Open',
  FUNDED: 'Funded',
  UNSUCCESSFUL: 'Target not reached',
  COMPLETED: 'Completed',
  SUSPENDED: 'Paused',
  CANCELLED: 'Cancelled',
  APPROVED: 'Approved',
};

async function gather(user) {
  const [s, h] = await Promise.all([summary(user), history(user)]);
  return { s, h, generatedAt: new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' }).format(new Date()) };
}

async function csvReport(user) {
  const { s, h, generatedAt } = await gather(user);
  const lines = [
    csvRow(['FundBridge portfolio report (SIMULATED)']),
    csvRow(['Investor', user.fullName]),
    csvRow(['Generated (Bangladesh time)', generatedAt]),
    csvRow(['Note', NOTICE]),
    '',
    csvRow(['MUTUAL FUND HOLDINGS (simulated units)']),
    csvRow(['Fund', 'Trading code', 'Category', 'Units', 'Average cost per unit (BDT)', 'Latest NAV (BDT)', 'NAV date', 'Cost (BDT)', 'Value at NAV (BDT)', 'Gain (BDT)', 'Gain %', 'Provenance']),
    ...s.funds.holdings.map((x) =>
      csvRow([x.fundName, x.tradingCode, x.category, x.units, x.averageCostPerUnit, x.latestNav, x.latestNavDate, x.costBdt, x.valueBdt, x.gainBdt, x.gainPct, x.dataProvenance]),
    ),
    csvRow(['Total', '', '', '', '', '', '', s.funds.totals.costBdt, s.funds.totals.valueBdt, s.funds.totals.gainBdt, s.funds.totals.gainPct, '']),
    csvRow(['Realized gain from withdrawals (BDT)', s.funds.totals.realizedGainBdt]),
    '',
    csvRow(['ALLOCATION BY CATEGORY (fund holdings only)']),
    csvRow(['Category', 'Value (BDT)', 'Share %']),
    ...s.funds.allocationByCategory.map((a) => csvRow([a.category, a.valueBdt, a.pct])),
    '',
    csvRow(['CROWDFUNDING PARTICIPATION (simulated contributions)']),
    csvRow(['Campaign', 'Campaign status', 'Contributed (BDT)', 'Reversed (BDT)', 'Contributions', 'Campaign progress %', 'Deadline']),
    ...s.crowdfunding.items.map((c) => csvRow([c.title, c.status, c.contributedBdt, c.reversedBdt, c.contributions, c.progressPct, c.endDate])),
    csvRow(['Total', '', s.crowdfunding.totals.contributedBdt]),
    '',
    csvRow(['TRANSACTIONS (approved simulated requests)']),
    csvRow(['Request date', 'Type', 'Fund', 'Units', 'NAV used (BDT)', 'NAV date', 'Amount (BDT)', 'Realized gain (BDT)', 'Units after']),
    ...h.events.map((e) => csvRow([e.effectiveDate, e.kind, e.fundName, e.units, e.navValue, e.navDate, e.amountBdt, e.realizedGainBdt, e.unitsAfter])),
  ];
  return csvDocument(lines);
}

async function pdfReport(user) {
  const { s, h, generatedAt } = await gather(user);
  const f = s.funds;
  const blocks = [
    { title: 'FundBridge portfolio report (Simulated)' },
    { text: `Investor: ${user.fullName}.  Generated ${generatedAt} (Bangladesh time).` },
    { text: NOTICE, size: 9 },
    { heading: '1. Mutual fund holdings (simulated units)' },
  ];
  if (f.holdings.length) {
    blocks.push({
      table: {
        columns: [
          { label: 'Fund', width: 0.31 },
          { label: 'Units', width: 0.13, align: 'right' },
          { label: 'NAV (date)', width: 0.17, align: 'right' },
          { label: 'Cost', width: 0.13, align: 'right' },
          { label: 'Value at NAV', width: 0.14, align: 'right' },
          { label: 'Gain', width: 0.12, align: 'right' },
        ],
        rows: [
          ...f.holdings.map((x) => [x.fundName, group(x.units, 6), x.latestNav ? `${group(x.latestNav, 4)} (${x.latestNavDate})` : 'Not available', tk(x.costBdt), tk(x.valueBdt), pctText(x.gainPct)]),
          Object.assign(['Total', '', '', tk(f.totals.costBdt), tk(f.totals.valueBdt), pctText(f.totals.gainPct)], { bold: true }),
        ],
      },
    });
    blocks.push({ text: `Simulated gain at NAV: ${tk(f.totals.gainBdt)}. Realized gain from approved withdrawals: ${tk(f.totals.realizedGainBdt)}. Gains are price changes at NAV and leave out dividends.` });
    if (f.allocationByCategory.length) {
      blocks.push({ heading: 'Allocation by category (fund holdings only)' });
      blocks.push({
        table: {
          columns: [
            { label: 'Category', width: 0.5 },
            { label: 'Value at NAV', width: 0.3, align: 'right' },
            { label: 'Share', width: 0.2, align: 'right' },
          ],
          rows: f.allocationByCategory.map((a) => [a.category, tk(a.valueBdt), `${a.pct.toFixed(2)}%`]),
        },
      });
    }
  } else blocks.push({ text: 'No fund holdings yet.' });

  const c = s.crowdfunding;
  blocks.push({ heading: '2. Crowdfunding participation (simulated contributions)' });
  if (c.items.length) {
    blocks.push({
      table: {
        columns: [
          { label: 'Campaign', width: 0.44 },
          { label: 'Status', width: 0.2 },
          { label: 'Contributed', width: 0.18, align: 'right' },
          { label: 'Progress', width: 0.18, align: 'right' },
        ],
        rows: [
          ...c.items.map((x) => [x.title, STATUS[x.status] || x.status, tk(x.contributedBdt), x.progressPct === null ? '-' : `${x.progressPct.toFixed(1)}%`]),
          Object.assign(['Total', '', tk(c.totals.contributedBdt), ''], { bold: true }),
        ],
      },
    });
  } else blocks.push({ text: 'No crowdfunding contributions yet.' });

  blocks.push({ heading: '3. Transactions (approved simulated requests)' });
  if (h.events.length) {
    blocks.push({
      table: {
        columns: [
          { label: 'Request date', width: 0.15 },
          { label: 'Type', width: 0.13 },
          { label: 'Fund', width: 0.3 },
          { label: 'Units', width: 0.14, align: 'right' },
          { label: 'NAV used', width: 0.12, align: 'right' },
          { label: 'Amount', width: 0.16, align: 'right' },
        ],
        rows: h.events.map((e) => [e.effectiveDate, e.kind === 'INVESTMENT' ? 'Investment' : 'Withdrawal', e.fundName, group(e.units, 6), group(e.navValue, 4), tk(e.amountBdt)]),
      },
    });
  } else blocks.push({ text: 'No approved requests yet.' });

  if (s.pending.investmentRequests + s.pending.withdrawalRequests > 0) {
    blocks.push({ text: `Waiting for review: ${s.pending.investmentRequests} investment and ${s.pending.withdrawalRequests} withdrawal request(s). They are not included above.` });
  }
  return buildPdf(blocks, 'FundBridge - SIMULATED portfolio report - not cash, not investment advice');
}

module.exports = { csvReport, pdfReport, group };
