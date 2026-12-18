/**
 * Six SAMPLE crowdfunding campaigns, one in each main state, for the demo.
 * Everything here is invented: organizers, projects, figures and backers. Nothing describes a real
 * company or a real offer, and every title says "(Sample)". Contributions are SAMPLE too: no money moved.
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const env = require('../../src/config/env');
const { todayInAppTimezone } = require('../../src/utils/http');
const { hashPassword } = require('../../src/modules/identity/password');
const { buildPdf } = require('../../src/shared/pdf');

const DOC_DIR = path.join(path.dirname(env.uploadDir), 'campaign-documents');

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const RISK_TEXT =
  'This is a SAMPLE disclosure written for a student project. In a real campaign, money can be lost in full. ' +
  'The project may be delayed or fail; costs may be higher than planned; expected returns are not guaranteed; ' +
  'contributions may be hard or impossible to withdraw before the end of the term; and the organizer may not be able to repay.';

const CAMPAIGNS = [
  {
    key: 'draft',
    status: 'DRAFT',
    title: 'Cold storage room for potato growers (Sample)',
    categoryCode: 'AGRICULTURE',
    summary: 'A small shared cold room so growers can store potatoes after harvest instead of selling all at once.',
    description: null, // a draft: still being written
    useOfFunds: null,
    returnModel: null,
    riskDisclosure: null,
    district: 'Munshiganj',
    targetAmountBdt: '1800000.00',
    start: 5,
    end: 50,
    path: [],
  },
  {
    key: 'review',
    status: 'UNDER_REVIEW',
    title: 'Tailoring workshop expansion for a women-led team (Sample)',
    categoryCode: 'SME',
    summary: 'Six more sewing machines and a cutting table so the workshop can take larger school-uniform orders.',
    description:
      'An invented small workshop with eight tailors wants to add six machines and a cutting table. The plan in this sample is to take bulk orders for school uniforms in the first two quarters of the year, when demand is highest, and to train two new tailors.',
    useOfFunds: 'Sewing machines (about 55%), cutting table and tools (15%), training for two new tailors (10%), first fabric stock (20%).',
    returnModel: 'Sample model: a share of net profit paid twice a year for three years. Illustrative only; not an offer.',
    riskDisclosure: RISK_TEXT,
    district: 'Gazipur',
    targetAmountBdt: '650000.00',
    start: 7,
    end: 60,
    path: [['SUBMITTED', 'OWNER', null, -3], ['UNDER_REVIEW', 'ADMIN', null, -2]],
  },
  {
    key: 'changes',
    status: 'CHANGES_REQUESTED',
    title: 'Village road culvert repair (Sample)',
    categoryCode: 'INFRASTRUCTURE',
    summary: 'Rebuild a broken culvert so vans and rickshaws can reach the weekly market in the rainy season.',
    description:
      'In this sample, a culvert on a village road has collapsed and the road floods for part of the year. The organizer plans to rebuild it with a local contractor and keep it maintained for five years through a small toll on market days.',
    useOfFunds: 'Materials (60%), contractor labour (30%), design and permits (10%).',
    returnModel: 'Sample model: repayment from market-day tolls over five years. Illustrative only; not an offer.',
    riskDisclosure: RISK_TEXT,
    district: 'Sirajganj',
    targetAmountBdt: '900000.00',
    start: 10,
    end: 70,
    reviewComment: 'Please add who gives the permission to build and collect a toll, and attach that letter. Also explain what happens to repayments if the toll is not allowed.',
    path: [['SUBMITTED', 'OWNER', null, -9], ['UNDER_REVIEW', 'ADMIN', null, -8], ['CHANGES_REQUESTED', 'ADMIN', 'reviewComment', -7]],
  },
  {
    key: 'open',
    status: 'OPEN',
    title: 'Rooftop solar for a small garment factory (Sample)',
    categoryCode: 'RENEWABLE_ENERGY',
    summary: 'Solar panels on the factory roof to cut daytime grid use and diesel generator hours.',
    description:
      'An invented garment factory wants to put solar panels on its roof. In this sample the panels would supply part of the daytime power and reduce how often the diesel generator runs. The organizer would share part of the saving on the electricity bill with contributors.',
    useOfFunds: 'Panels and mounting (65%), inverters and wiring (25%), installation and safety checks (10%).',
    returnModel: 'Sample model: part of the monthly bill saving paid quarterly for four years. Illustrative only; not an offer.',
    riskDisclosure: RISK_TEXT,
    district: 'Narayanganj',
    targetAmountBdt: '2500000.00',
    start: -10,
    end: 25,
    path: [['SUBMITTED', 'OWNER', null, -16], ['UNDER_REVIEW', 'ADMIN', null, -15], ['APPROVED', 'ADMIN', null, -12], ['OPEN', 'SYSTEM', null, -10]],
    backers: [[1, 150000], [2, 200000], [3, 100000], [1, 50000], [0, 25000], [3, 75000]],
    updates: [['Installer shortlisted (Sample)', 'Sample update: three installers sent quotes. The organizer will choose one after the campaign closes.', -4]],
  },
  {
    key: 'funded',
    status: 'FUNDED',
    title: 'Solar irrigation pumps for a farmers cooperative (Sample)',
    categoryCode: 'AGRICULTURE',
    summary: 'Two solar water pumps shared by a cooperative, replacing hired diesel pumps in the dry season.',
    description:
      'In this sample, a farmers cooperative rents diesel pumps every dry season. The plan is to buy two solar pumps and charge members a small fee per hour of water, which repays contributors.',
    useOfFunds: 'Pumps and panels (70%), pipes and channels (20%), training and spare parts (10%).',
    returnModel: 'Sample model: water fees shared with contributors over three seasons. Illustrative only; not an offer.',
    riskDisclosure: RISK_TEXT,
    district: 'Rangpur',
    targetAmountBdt: '450000.00',
    start: -60,
    end: -15,
    path: [['SUBMITTED', 'OWNER', null, -70], ['UNDER_REVIEW', 'ADMIN', null, -68], ['APPROVED', 'ADMIN', null, -65], ['OPEN', 'SYSTEM', null, -60], ['FUNDED', 'SYSTEM', null, -21]],
    backers: [[1, 200000], [2, 150000], [0, 100000]],
    updates: [
      ['Target reached (Sample)', 'Sample update: the target was reached. Pumps are ordered for delivery before the dry season.', -20],
      ['Pumps delivered (Sample)', 'Sample update: both pumps arrived and were tested at the cooperative.', -6],
    ],
  },
  {
    key: 'unsuccessful',
    status: 'UNSUCCESSFUL',
    title: 'Bakery oven upgrade (Sample)',
    categoryCode: 'SME',
    summary: 'A larger gas oven so a neighbourhood bakery can bake for two nearby shops.',
    description:
      'An invented bakery wanted a bigger oven to supply two shops nearby. In this sample the campaign did not reach its target, so under the all-or-nothing rule nothing is released.',
    useOfFunds: 'Oven (75%), installation and ventilation (25%).',
    returnModel: 'Sample model: fixed monthly repayment over two years. Illustrative only; not an offer.',
    riskDisclosure: RISK_TEXT,
    district: 'Khulna',
    targetAmountBdt: '400000.00',
    start: -70,
    end: -20,
    path: [['SUBMITTED', 'OWNER', null, -80], ['UNDER_REVIEW', 'ADMIN', null, -78], ['APPROVED', 'ADMIN', null, -75], ['OPEN', 'SYSTEM', null, -70], ['UNSUCCESSFUL', 'SYSTEM', null, -19]],
    backers: [[1, 60000], [2, 40000], [3, 20000]],
  },
];

function proposalPdf(c) {
  const blocks = [
    { title: c.title },
    { text: 'SAMPLE PROPOSAL for the FundBridge student project. Invented organizer, project and figures. Not an offer to invest.' },
    { heading: '1. Summary' },
    { text: c.summary },
    { heading: '2. The project' },
    { text: c.description || 'Not written yet (draft).' },
    { heading: '3. Use of funds' },
    { text: c.useOfFunds || 'Not written yet (draft).' },
    { heading: '4. Return model' },
    { text: c.returnModel || 'Not written yet (draft).' },
    { heading: '5. Risks' },
    { text: RISK_TEXT },
    { text: 'Funding rule on FundBridge: all-or-nothing. If the target is not reached by the deadline, the campaign is unsuccessful and nothing is released. On FundBridge every contribution is simulated and no money moves.' },
  ];
  return buildPdf(blocks, 'SAMPLE document - FundBridge student project - not an offer');
}

async function seedCampaigns(conn, { log = console.log } = {}) {
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of ['contributions', 'campaignUpdates', 'campaignDocuments', 'campaignStatusHistory', 'campaigns', 'organizerProfiles']) {
    await conn.query(`TRUNCATE TABLE ${t}`);
  }
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  await fs.rm(DOC_DIR, { recursive: true, force: true });
  await fs.mkdir(DOC_DIR, { recursive: true });

  const [[organizer]] = await conn.query("SELECT id FROM users WHERE email = 'organizer@fundbridge.test'");
  const [[admin]] = await conn.query("SELECT id FROM users WHERE email = 'admin@fundbridge.test'");
  await conn.query(
    'INSERT INTO organizerProfiles (userId, organizationName, about, district) VALUES (?, ?, ?, ?)',
    [organizer.id, 'Demo Community Projects (Sample)', 'An invented organizer used to demonstrate FundBridge crowdfunding.', 'Dhaka'],
  );

  // Backers for the sample contributions. They cannot sign in (random password).
  // Backer 0 is the demo investor, so their portfolio shows crowdfunding participation.
  const [[demoInvestor]] = await conn.query("SELECT id FROM users WHERE email = 'investor@fundbridge.test'");
  const backers = { 0: demoInvestor.id };
  for (const n of [1, 2, 3]) {
    const [res] = await conn.query('INSERT INTO users (email, passwordHash, fullName) VALUES (?, ?, ?)', [
      `sample.backer${n}@fundbridge.test`,
      await hashPassword(crypto.randomBytes(24).toString('base64url')),
      `Sample Backer ${n}`,
    ]);
    await conn.query("INSERT INTO userRoles (userId, roleCode) VALUES (?, 'INVESTOR')", [res.insertId]);
    backers[n] = res.insertId;
  }

  const today = todayInAppTimezone();
  const at = (days) => `${addDays(today, days)} 09:00:00`;
  for (const c of CAMPAIGNS) {
    const [res] = await conn.query(
      `INSERT INTO campaigns (organizerId, title, categoryCode, summary, description, useOfFunds, returnModel, riskDisclosure, district,
                              targetAmountBdt, startDate, endDate, status, reviewComment, dataProvenance, submittedAt, openedAt, closedAt, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SAMPLE', ?, ?, ?, ?)`,
      [
        organizer.id,
        c.title,
        c.categoryCode,
        c.summary,
        c.description,
        c.useOfFunds,
        c.returnModel,
        c.riskDisclosure,
        c.district,
        c.targetAmountBdt,
        addDays(today, c.start),
        addDays(today, c.end),
        c.status,
        c.reviewComment || null,
        c.path.length ? at(c.path[0][3]) : null,
        c.path.find((p) => p[0] === 'OPEN') ? at(c.path.find((p) => p[0] === 'OPEN')[3]) : null,
        ['FUNDED', 'UNSUCCESSFUL'].includes(c.status) ? at(c.path[c.path.length - 1][3]) : null,
        at(c.path.length ? c.path[0][3] - 2 : -1),
      ],
    );
    const id = res.insertId;

    let from = null;
    const history = [[ 'DRAFT', 'OWNER', null, c.path.length ? c.path[0][3] - 2 : -1 ], ...c.path];
    for (const [to, kind, comment, day] of history) {
      await conn.query(
        'INSERT INTO campaignStatusHistory (campaignId, fromStatus, toStatus, actorId, actorKind, comment, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, from, to, kind === 'OWNER' ? organizer.id : kind === 'ADMIN' ? admin.id : null, kind, comment ? c[comment] : null, at(day)],
      );
      from = to;
    }

    const pdf = proposalPdf(c);
    const stored = `${crypto.randomUUID()}.pdf`;
    await fs.writeFile(path.join(DOC_DIR, stored), pdf);
    await conn.query(
      `INSERT INTO campaignDocuments (campaignId, title, docType, storedFileName, originalFileName, mimeType, sizeBytes, uploadedBy, createdAt)
       VALUES (?, ?, 'PROPOSAL', ?, ?, 'application/pdf', ?, ?, ?)`,
      [id, 'Project proposal (Sample)', stored, `proposal-${c.key}-sample.pdf`, pdf.length, organizer.id, at(c.path.length ? c.path[0][3] - 1 : -1)],
    );

    let day = c.start;
    for (const [n, amount] of c.backers || []) {
      if (!amount) continue;
      day += 2;
      await conn.query(
        "INSERT INTO contributions (campaignId, investorId, amountBdt, status, dataProvenance, createdAt) VALUES (?, ?, ?, 'VALID', 'SAMPLE', ?)",
        [id, backers[n], amount, at(Math.min(day, -1))],
      );
    }
    for (const [title, body, d] of c.updates || []) {
      await conn.query('INSERT INTO campaignUpdates (campaignId, authorId, title, body, createdAt) VALUES (?, ?, ?, ?, ?)', [id, organizer.id, title, body, at(d)]);
    }
    log(`  ${c.status.padEnd(18)} ${c.title}`);
  }
}

module.exports = { seedCampaigns };
