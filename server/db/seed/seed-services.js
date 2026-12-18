/**
 * SAMPLE data for Part 5: the demo expert's profile and open times, two consultations, two complaints
 * and a few notifications, so each screen has something to show. All of it is invented and says so.
 */
const { notify } = require('../../src/shared/notify');

const DAY = 864e5;
const BD_OFFSET_HOURS = 6; // Bangladesh Standard Time, UTC+6 all year

/** A Bangladesh calendar day `days` from today at hh:mm Bangladesh time, as a UTC Date. */
function dhakaAt(days, hh, mm = 0) {
  const nowBd = new Date(Date.now() + BD_OFFSET_HOURS * 3600e3);
  const d = new Date(Date.UTC(nowBd.getUTCFullYear(), nowBd.getUTCMonth(), nowBd.getUTCDate() + days, hh - BD_OFFSET_HOURS, mm));
  return d;
}
const weekdayBd = (date) => new Date(date.getTime() + BD_OFFSET_HOURS * 3600e3).getUTCDay(); // 0 = Sunday

async function seedServices(conn, { log = console.log } = {}) {
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of ['notifications', 'consultationMessages', 'consultationBookings', 'expertSlots', 'expertProfiles', 'complaintAttachments', 'complaintEvents', 'complaints']) {
    await conn.query(`TRUNCATE TABLE ${t}`);
  }
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');

  const byEmail = async (email) => (await conn.query('SELECT id, fullName FROM users WHERE email = ?', [email]))[0][0];
  const expert = await byEmail('expert@fundbridge.test');
  const investor = await byEmail('investor@fundbridge.test');
  const admin = await byEmail('admin@fundbridge.test');
  const organizer = await byEmail('organizer@fundbridge.test');

  // ---------- expert profile and availability ----------
  await conn.query(
    `INSERT INTO expertProfiles (userId, headline, bio, specialties, languages, qualifications, sessionMinutes) VALUES (?, ?, ?, ?, ?, ?, 30)`,
    [
      expert.id,
      'Mutual fund basics and reading fund documents (sample profile)',
      'A sample profile for the FundBridge demo. Explains how mutual funds, NAV, fees and risk work, in plain Bangla or English. ' +
        'Sessions are educational only: no recommendation to buy or sell anything.',
      'Mutual fund basics, Reading a fact sheet, Risk and diversification, Crowdfunding risks',
      'Bangla, English',
      'Sample: invented for the demo',
    ],
  );
  let slots = 0;
  for (let day = 1; day <= 14; day += 1) {
    for (const [hh, mm] of [[15, 0], [16, 30]]) {
      const start = dhakaAt(day, hh, mm);
      if ([5, 6].includes(weekdayBd(start))) continue; // Friday and Saturday off
      await conn.query('INSERT INTO expertSlots (expertId, startsAt, endsAt) VALUES (?, ?, ?)', [expert.id, start, new Date(start.getTime() + 30 * 60e3)]);
      slots += 1;
    }
  }

  // A confirmed consultation in a few days, with two messages.
  const [[upcoming]] = await conn.query("SELECT * FROM expertSlots WHERE expertId = ? AND status = 'OPEN' AND startsAt > ? ORDER BY startsAt LIMIT 1", [
    expert.id,
    new Date(Date.now() + 2 * DAY),
  ]);
  await conn.query("UPDATE expertSlots SET status = 'BOOKED' WHERE id = ?", [upcoming.id]);
  const [b1] = await conn.query(
    `INSERT INTO consultationBookings (slotId, expertId, investorId, topic, question, startsAt, endsAt, status, confirmedAt, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?)`,
    [
      upcoming.id,
      expert.id,
      investor.id,
      'Why NAV and market price differ for closed-end funds (sample)',
      'Sample question: my simulated portfolio holds a closed-end fund. Why is its market price different from its NAV?',
      upcoming.startsAt,
      upcoming.endsAt,
      new Date(Date.now() - DAY),
      new Date(Date.now() - 2 * DAY),
    ],
  );
  await conn.query('INSERT INTO consultationMessages (bookingId, senderId, body, createdAt) VALUES ?', [
    [
      [b1.insertId, investor.id, 'Hello, I would like to understand how NAV and price differ for closed-end funds. (sample message)', new Date(Date.now() - 2 * DAY)],
      [b1.insertId, expert.id, 'Thanks. We will go through NAV, market price and what a discount means. Educational only, no buy or sell advice. (sample message)', new Date(Date.now() - DAY)],
    ],
  ]);

  // A finished one in the past.
  const past = dhakaAt(-9, 15, 0);
  const [ps] = await conn.query("INSERT INTO expertSlots (expertId, startsAt, endsAt, status) VALUES (?, ?, ?, 'BOOKED')", [expert.id, past, new Date(past.getTime() + 30 * 60e3)]);
  await conn.query(
    `INSERT INTO consultationBookings (slotId, expertId, investorId, topic, startsAt, endsAt, status, expertNote, confirmedAt, completedAt, reminderSentAt, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?, ?, ?, ?)`,
    [
      ps.insertId,
      expert.id,
      investor.id,
      'How to read a fund fact sheet (sample)',
      past,
      new Date(past.getTime() + 30 * 60e3),
      'Sample note: went through objective, expense ratio and the risk section of a fact sheet.',
      new Date(past.getTime() - 3 * DAY),
      new Date(past.getTime() + 35 * 60e3),
      new Date(past.getTime() - DAY),
      new Date(past.getTime() - 4 * DAY),
    ],
  );

  // ---------- complaints ----------
  const complaint = async (c, events) => {
    const [res] = await conn.query(
      'INSERT INTO complaints (userId, category, subject, description, relatedLink, status, assignedTo, resolution, resolvedBy, resolvedAt, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [investor.id, c.category, c.subject, c.description, c.relatedLink || null, c.status, c.assignedTo || null, c.resolution || null, c.resolution ? admin.id : null, c.resolvedAt || null, events[0][4]],
    );
    for (const [actor, actorKind, kind, [fromStatus, toStatus], at, body] of events) {
      await conn.query('INSERT INTO complaintEvents (complaintId, actorId, actorKind, kind, fromStatus, toStatus, body, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
        res.insertId,
        actor.id,
        actorKind,
        kind,
        fromStatus,
        toStatus,
        body || null,
        at,
      ]);
    }
    return res.insertId;
  };
  const ago = (d, h = 0) => new Date(Date.now() - d * DAY - h * 3600e3);
  const c1 = await complaint(
    {
      category: 'FUND_DATA',
      subject: 'A fund page shows an old NAV date (sample)',
      description: 'Sample complaint: the NAV date on one fund page looked older than the date on the asset manager’s website when I checked.',
      relatedLink: '/funds/11',
      status: 'IN_PROGRESS',
      assignedTo: admin.id,
    },
    [
      [investor, 'USER', 'SUBMITTED', [null, 'OPEN'], ago(3)],
      [admin, 'ADMIN', 'ASSIGNED', ['OPEN', 'IN_PROGRESS'], ago(2, 20), `Assigned to ${admin.fullName}`],
      [admin, 'ADMIN', 'COMMENT', [null, null], ago(2, 19), 'Thank you. We are checking the source page and will reply here. (sample)'],
      [investor, 'USER', 'COMMENT', [null, null], ago(1), 'Thanks, it was the fixed income fund. (sample)'],
    ],
  );
  await complaint(
    {
      category: 'REQUEST',
      subject: 'My investment request waited two days for review (sample)',
      description: 'Sample complaint: I sent a simulated investment request and it stayed waiting for two days.',
      status: 'RESOLVED',
      assignedTo: admin.id,
      resolution: 'Sample resolution: requests are reviewed on working days; yours arrived on a weekend. It has now been reviewed.',
      resolvedAt: ago(5),
    },
    [
      [investor, 'USER', 'SUBMITTED', [null, 'OPEN'], ago(8)],
      [admin, 'ADMIN', 'ASSIGNED', ['OPEN', 'IN_PROGRESS'], ago(7), `Assigned to ${admin.fullName}`],
      [admin, 'ADMIN', 'RESOLVED', ['IN_PROGRESS', 'RESOLVED'], ago(5), 'Sample resolution: requests are reviewed on working days; yours arrived on a weekend. It has now been reviewed.'],
    ],
  );

  // ---------- notifications ----------
  const n = (userId, category, title, body, link, at, read) =>
    notify(conn, userId, { category, title, body, link, createdAt: at }).then(async () => {
      if (read) await conn.query('UPDATE notifications SET readAt = ? WHERE userId = ? AND title = ? AND readAt IS NULL', [at, userId, title]);
    });
  await n(investor.id, 'REQUEST', 'Investment request approved', 'Sample: your request was valued at the NAV on or before its date.', '/portfolio/requests', ago(12), true);
  await n(investor.id, 'COMPLAINT', 'Your complaint C-00002 was resolved', 'Sample resolution posted.', '/complaints/2', ago(5), true);
  await n(investor.id, 'CONSULTATION', `${expert.fullName} confirmed your consultation`, 'Why NAV and market price differ for closed-end funds (sample)', `/consultations/${b1.insertId}`, ago(1, 2), false);
  await n(investor.id, 'COMPLAINT', `Reply on your complaint C-${String(c1).padStart(5, "0")}`, 'Thank you. We are checking the source page and will reply here. (sample)', `/complaints/${c1}`, ago(2, 19), false);
  await n(expert.id, 'CONSULTATION', 'New consultation request', `${investor.fullName}: Why NAV and market price differ for closed-end funds (sample)`, `/consultations/${b1.insertId}`, ago(2), true);
  await n(admin.id, 'COMPLAINT', `${investor.fullName} replied on C-${String(c1).padStart(5, "0")}`, 'Thanks, it was the fixed income fund. (sample)', `/admin/complaints/${c1}`, ago(1), false);
  await n(organizer.id, 'CAMPAIGN', 'Changes requested: Village road culvert repair (Sample)', 'See the reviewer’s note on the campaign.', '/organizer/campaigns/3', ago(7), false);

  log(`  expert profile with ${slots} open times, 2 consultations, 2 complaints, 7 notifications`);
}

module.exports = { seedServices };
