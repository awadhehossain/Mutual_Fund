const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { notify } = require('../../shared/notify');
const { hasRole } = require('../../shared/roles');
const { toIso } = require('../../shared/time');
const rules = require('./consultationRules');

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const MAX_SLOT_DAYS_AHEAD = 90;
const DHAKA = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const when = (d) => DHAKA.format(new Date(d));
const asDate = (v) => (v instanceof Date ? v : new Date(`${String(v).replace(' ', 'T')}Z`));
const splitList = (s) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : []);

// ---------- expert profiles (public) ----------

const PROFILE_COLUMNS = `u.id, u.fullName, p.headline, p.bio, p.specialties, p.languages, p.qualifications, p.sessionMinutes, p.acceptingBookings`;
const PROFILE_FROM = `FROM expertProfiles p JOIN users u ON u.id = p.userId
  JOIN userRoles ur ON ur.userId = u.id AND ur.roleCode = 'EXPERT'
  WHERE u.status = 'ACTIVE'`;

const toProfile = (p) => ({
  id: p.id,
  name: p.fullName,
  headline: p.headline,
  bio: p.bio,
  specialties: splitList(p.specialties),
  languages: splitList(p.languages),
  qualifications: p.qualifications,
  sessionMinutes: p.sessionMinutes,
  acceptingBookings: Boolean(p.acceptingBookings),
});
const toSlot = (s) => ({ id: s.id, startsAt: toIso(s.startsAt), endsAt: toIso(s.endsAt), status: s.status });

async function openSlots(db, expertIds, { limitPerExpert = 200 } = {}) {
  if (!expertIds.length) return new Map();
  const earliest = new Date(Date.now() + rules.MIN_LEAD_HOURS * HOUR);
  const [rows] = await db.query("SELECT * FROM expertSlots WHERE expertId IN (?) AND status = 'OPEN' AND startsAt >= ? ORDER BY startsAt", [expertIds, earliest]);
  const map = new Map(expertIds.map((id) => [id, []]));
  for (const r of rows) if (map.get(r.expertId).length < limitPerExpert) map.get(r.expertId).push(r);
  return map;
}

async function listExperts() {
  const [rows] = await pool.query(`SELECT ${PROFILE_COLUMNS} ${PROFILE_FROM} ORDER BY u.fullName`);
  const slots = await openSlots(pool, rows.map((r) => r.id));
  return rows.map((p) => {
    const s = p.acceptingBookings ? slots.get(p.id) : [];
    return { ...toProfile(p), openSlotCount: s.length, nextSlots: s.slice(0, 3).map(toSlot) };
  });
}

async function getExpert(id) {
  const [[p]] = await pool.query(`SELECT ${PROFILE_COLUMNS} ${PROFILE_FROM} AND u.id = ?`, [id]);
  if (!p) throw new AppError(404, 'EXPERT_NOT_FOUND', `Expert ${id} was not found.`);
  const slots = p.acceptingBookings ? (await openSlots(pool, [id])).get(id) : [];
  return { ...toProfile(p), openSlots: slots.filter((s) => asDate(s.startsAt) - Date.now() <= 30 * DAY).map(toSlot) };
}

// ---------- the expert's own profile and availability ----------

async function getMyProfile(user) {
  const [[p]] = await pool.query('SELECT * FROM expertProfiles WHERE userId = ?', [user.id]);
  return p ? toProfile({ ...p, id: user.id, fullName: user.fullName }) : null;
}

async function saveMyProfile(user, b) {
  await pool.query(
    `INSERT INTO expertProfiles (userId, headline, bio, specialties, languages, qualifications, sessionMinutes, acceptingBookings)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE headline = VALUES(headline), bio = VALUES(bio), specialties = VALUES(specialties), languages = VALUES(languages),
       qualifications = VALUES(qualifications), sessionMinutes = VALUES(sessionMinutes), acceptingBookings = VALUES(acceptingBookings)`,
    [user.id, b.headline, b.bio, b.specialties.join(', ') || null, b.languages.join(', '), b.qualifications, b.sessionMinutes, b.acceptingBookings ? 1 : 0],
  );
  return getMyProfile(user);
}

async function mySlots(user) {
  const [rows] = await pool.query(
    `SELECT s.*, b.id AS bookingId, b.status AS bookingStatus, iu.fullName AS investorName, b.topic
       FROM expertSlots s
       LEFT JOIN consultationBookings b ON b.slotId = s.id AND b.status IN ('REQUESTED','CONFIRMED')
       LEFT JOIN users iu ON iu.id = b.investorId
      WHERE s.expertId = ? AND s.status <> 'WITHDRAWN' AND s.endsAt >= ?
      ORDER BY s.startsAt`,
    [user.id, new Date()],
  );
  return rows.map((r) => ({ ...toSlot(r), booking: r.bookingId ? { id: r.bookingId, status: r.bookingStatus, investorName: r.investorName, topic: r.topic } : null }));
}

/** Adds one slot, or the same time on each of the next weeks. Slots that would overlap are skipped. */
async function addSlots(user, { startsAt, repeatWeeks = 1 }) {
  const [[profile]] = await pool.query('SELECT sessionMinutes FROM expertProfiles WHERE userId = ?', [user.id]);
  if (!profile) throw new AppError(422, 'PROFILE_REQUIRED', 'Fill in your expert profile first.');
  const first = new Date(startsAt);
  if (first - Date.now() < HOUR) throw new AppError(422, 'TOO_SOON', 'A slot must start at least one hour from now.', [{ field: 'startsAt', message: 'Choose a later time.' }]);
  if (first - Date.now() > MAX_SLOT_DAYS_AHEAD * DAY) throw new AppError(422, 'TOO_FAR', `Slots can be added up to ${MAX_SLOT_DAYS_AHEAD} days ahead.`, [{ field: 'startsAt', message: 'Choose an earlier date.' }]);
  const added = [];
  const skipped = [];
  await withTransaction(async (conn) => {
    await conn.query('SELECT userId FROM expertProfiles WHERE userId = ? FOR UPDATE', [user.id]); // one slot editor at a time
    for (let w = 0; w < repeatWeeks; w += 1) {
      const start = new Date(first.getTime() + w * 7 * DAY);
      if (start - Date.now() > MAX_SLOT_DAYS_AHEAD * DAY) break;
      const end = new Date(start.getTime() + profile.sessionMinutes * 60e3);
      const [[clash]] = await conn.query("SELECT id FROM expertSlots WHERE expertId = ? AND status <> 'WITHDRAWN' AND startsAt < ? AND endsAt > ? LIMIT 1", [user.id, end, start]);
      if (clash) {
        skipped.push(start.toISOString());
        continue;
      }
      const [res] = await conn.query('INSERT INTO expertSlots (expertId, startsAt, endsAt) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE status = IF(status = \'WITHDRAWN\', \'OPEN\', status), endsAt = IF(status = \'OPEN\', VALUES(endsAt), endsAt)', [
        user.id,
        start,
        end,
      ]);
      added.push(res.insertId || start.toISOString());
    }
  });
  return { added: added.length, skipped, slots: await mySlots(user) };
}

async function withdrawSlot(user, slotId) {
  await withTransaction(async (conn) => {
    const [[s]] = await conn.query('SELECT * FROM expertSlots WHERE id = ? AND expertId = ? FOR UPDATE', [slotId, user.id]);
    if (!s) throw new AppError(404, 'SLOT_NOT_FOUND', 'Slot not found.');
    if (s.status !== 'OPEN') throw new AppError(409, 'SLOT_BOOKED', 'This slot has a booking. Cancel the booking instead.');
    await conn.query("UPDATE expertSlots SET status = 'WITHDRAWN' WHERE id = ?", [slotId]);
  });
  return mySlots(user);
}

// ---------- bookings ----------

const BOOKING_COLUMNS = `b.*, eu.fullName AS expertName, p.headline AS expertHeadline, iu.fullName AS investorName`;
const BOOKING_FROM = `FROM consultationBookings b JOIN users eu ON eu.id = b.expertId LEFT JOIN expertProfiles p ON p.userId = b.expertId JOIN users iu ON iu.id = b.investorId`;

async function findBooking(db, id, { forUpdate = false } = {}) {
  if (forUpdate) await db.query('SELECT id FROM consultationBookings WHERE id = ? FOR UPDATE', [id]);
  const [rows] = await db.query(`SELECT ${BOOKING_COLUMNS} ${BOOKING_FROM} WHERE b.id = ?`, [id]);
  return rows[0] || null;
}

const sideOf = (b, user) => (b.investorId === user.id ? 'INVESTOR' : b.expertId === user.id ? 'EXPERT' : null);

/** Only the two people in a consultation can see it; anyone else gets 404. */
async function getParticipant(db, id, user, opts) {
  const b = await findBooking(db, id, opts);
  if (!b || !sideOf(b, user)) throw new AppError(404, 'CONSULTATION_NOT_FOUND', `Consultation ${id} was not found.`);
  return b;
}

function toBooking(b, user) {
  const side = sideOf(b, user);
  const now = new Date();
  const moves = rules.TRANSITIONS.filter((t) => t.from === b.status && t.who.includes(side))
    .filter((t) => (t.when === 'BEFORE_START' ? asDate(b.startsAt) > now : asDate(b.startsAt) <= now))
    .map((t) => ({ to: t.to, reasonRequired: Boolean(t.reason && t.reason.includes(side)) }));
  return {
    id: b.id,
    role: side,
    status: b.status,
    topic: b.topic,
    question: b.question,
    startsAt: toIso(b.startsAt),
    endsAt: toIso(b.endsAt),
    // Each side sees the other's name only: no email, no portfolio.
    expert: { id: b.expertId, name: b.expertName, headline: b.expertHeadline },
    investor: { name: b.investorName },
    meetingLink: ['CONFIRMED', 'COMPLETED'].includes(b.status) ? b.meetingLink : null,
    expertNote: b.expertNote,
    cancelledBy: b.cancelledBy,
    cancelReason: b.cancelReason,
    confirmedAt: toIso(b.confirmedAt),
    completedAt: toIso(b.completedAt),
    createdAt: toIso(b.createdAt),
    canMessage: rules.canMessage(b.status),
    allowedMoves: moves,
  };
}

async function book(user, { slotId, topic, question }) {
  const id = await withTransaction(async (conn) => {
    const [[slot]] = await conn.query('SELECT * FROM expertSlots WHERE id = ? FOR UPDATE', [slotId]); // one booking per slot
    if (!slot) throw new AppError(404, 'SLOT_NOT_FOUND', 'That time is no longer available.');
    if (slot.status !== 'OPEN') throw new AppError(409, 'SLOT_TAKEN', 'Someone else has just booked this time. Please choose another.');
    if (asDate(slot.startsAt) - Date.now() < rules.MIN_LEAD_HOURS * HOUR) throw new AppError(409, 'SLOT_TOO_SOON', `Book at least ${rules.MIN_LEAD_HOURS} hours ahead.`);
    if (slot.expertId === user.id) throw new AppError(403, 'OWN_SLOT', 'You cannot book your own time.');
    const [[expert]] = await conn.query(
      "SELECT p.acceptingBookings, u.fullName FROM expertProfiles p JOIN users u ON u.id = p.userId WHERE p.userId = ? AND u.status = 'ACTIVE'",
      [slot.expertId],
    );
    if (!expert || !expert.acceptingBookings) throw new AppError(409, 'EXPERT_NOT_ACCEPTING', 'This expert is not taking bookings right now.');
    const [[{ active, sameExpert }]] = await conn.query(
      `SELECT COUNT(*) AS active, COALESCE(SUM(expertId = ?), 0) AS sameExpert FROM consultationBookings
        WHERE investorId = ? AND status IN ('REQUESTED','CONFIRMED') AND startsAt > ?`,
      [slot.expertId, user.id, new Date()],
    );
    if (Number(sameExpert) > 0) throw new AppError(409, 'ALREADY_BOOKED_WITH_EXPERT', 'You already have an upcoming consultation with this expert.');
    if (Number(active) >= rules.MAX_ACTIVE_PER_INVESTOR) throw new AppError(409, 'TOO_MANY_BOOKINGS', `You can have at most ${rules.MAX_ACTIVE_PER_INVESTOR} upcoming consultations.`);
    await conn.query("UPDATE expertSlots SET status = 'BOOKED' WHERE id = ?", [slotId]);
    const [res] = await conn.query('INSERT INTO consultationBookings (slotId, expertId, investorId, topic, question, startsAt, endsAt) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      slotId,
      slot.expertId,
      user.id,
      topic,
      question || null,
      slot.startsAt,
      slot.endsAt,
    ]);
    await notify(conn, slot.expertId, {
      category: 'CONSULTATION',
      title: 'New consultation request',
      body: `${user.fullName} asked for ${when(asDate(slot.startsAt))}: ${topic}`,
      link: `/consultations/${res.insertId}`,
    });
    return res.insertId;
  });
  return toBooking(await findBooking(pool, id), user);
}

async function listMine(user) {
  const [rows] = await pool.query(
    `SELECT ${BOOKING_COLUMNS} ${BOOKING_FROM} WHERE b.investorId = ? OR b.expertId = ?
      ORDER BY (b.status IN ('REQUESTED','CONFIRMED') AND b.endsAt >= UTC_TIMESTAMP()) DESC, b.startsAt DESC LIMIT 200`,
    [user.id, user.id],
  );
  return rows.map((b) => toBooking(b, user));
}

const get = async (id, user) => toBooking(await getParticipant(pool, id, user), user);

const SLOT_AFTER = { DECLINED: 'OPEN', CANCELLED_BY_INVESTOR: 'OPEN', CANCELLED_BY_EXPERT: 'WITHDRAWN', EXPIRED: 'WITHDRAWN' };

async function applyMove(conn, b, to, side, { reason = null, meetingLink = null, note = null }) {
  const check = rules.checkBookingMove(b.status, to, side, { startsAt: asDate(b.startsAt), reason });
  if (!check.ok) throw new AppError(check.status, check.code, check.message);
  const set = { status: to };
  if (to === 'CONFIRMED') Object.assign(set, { confirmedAt: new Date(), meetingLink: meetingLink || null });
  if (to === 'DECLINED') set.expertNote = reason.trim();
  if (to === 'CANCELLED') Object.assign(set, { cancelledBy: side, cancelReason: reason ? reason.trim() : null });
  if (to === 'COMPLETED') Object.assign(set, { completedAt: new Date(), expertNote: note ? note.trim() : b.expertNote });
  const keys = Object.keys(set);
  await conn.query(`UPDATE consultationBookings SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map((k) => set[k]), b.id]);

  // Give the time back: open again if it is still bookable, otherwise take it off the list.
  const key = to === 'CANCELLED' ? `CANCELLED_BY_${side}` : to;
  if (SLOT_AFTER[key]) {
    const stillBookable = asDate(b.startsAt) - Date.now() >= rules.MIN_LEAD_HOURS * HOUR;
    await conn.query('UPDATE expertSlots SET status = ? WHERE id = ?', [SLOT_AFTER[key] === 'OPEN' && stillBookable ? 'OPEN' : 'WITHDRAWN', b.slotId]);
  }

  const time = when(asDate(b.startsAt));
  const link = `/consultations/${b.id}`;
  const messages = {
    CONFIRMED: [b.investorId, `${b.expertName} confirmed your consultation`, `${time}: ${b.topic}`],
    DECLINED: [b.investorId, `${b.expertName} can't take your consultation`, reason && reason.trim()],
    CANCELLED: side === 'INVESTOR' ? [b.expertId, `${b.investorName} cancelled a consultation`, `${time}: ${b.topic}`] : [b.investorId, `${b.expertName} cancelled your consultation`, reason && reason.trim()],
    COMPLETED: [b.investorId, `Consultation with ${b.expertName} marked completed`, note ? note.trim().slice(0, 200) : b.topic],
    EXPIRED: [[b.investorId, b.expertId], 'A consultation request expired', `${time}: no answer before the start time.`],
  };
  const [to_, title, body] = messages[to];
  await notify(conn, to_, { category: 'CONSULTATION', title, body, link });
}

async function move(id, user, to, extra) {
  await withTransaction(async (conn) => {
    const b = await getParticipant(conn, id, user, { forUpdate: true });
    await applyMove(conn, b, to, sideOf(b, user), extra);
  });
  return get(id, user);
}

// ---------- messages (asynchronous chat between the two people) ----------

async function listMessages(id, user, afterId = 0) {
  await getParticipant(pool, id, user);
  const [rows] = await pool.query(
    `SELECT m.id, m.senderId, m.body, m.createdAt, u.fullName AS senderName FROM consultationMessages m LEFT JOIN users u ON u.id = m.senderId
      WHERE m.bookingId = ? AND m.id > ? ORDER BY m.id LIMIT 200`,
    [id, afterId],
  );
  return rows.map((m) => ({ id: Number(m.id), mine: m.senderId === user.id, senderName: m.senderName, body: m.body, createdAt: toIso(m.createdAt) }));
}

async function sendMessage(id, user, text) {
  await withTransaction(async (conn) => {
    const b = await getParticipant(conn, id, user, { forUpdate: true });
    if (!rules.canMessage(b.status)) throw new AppError(409, 'CONSULTATION_CLOSED', 'Messages can no longer be sent for this consultation.');
    await conn.query('INSERT INTO consultationMessages (bookingId, senderId, body) VALUES (?, ?, ?)', [id, user.id, text]);
    const other = sideOf(b, user) === 'INVESTOR' ? b.expertId : b.investorId;
    const link = `/consultations/${id}`;
    // One unread "new message" notification per consultation is enough.
    const [[waiting]] = await conn.query("SELECT id FROM notifications WHERE userId = ? AND link = ? AND readAt IS NULL AND title LIKE 'New message%' LIMIT 1", [other, link]);
    if (!waiting) await notify(conn, other, { category: 'CONSULTATION', title: `New message from ${user.fullName}`, body: text.slice(0, 200), link });
  });
  return listMessages(id, user);
}

// ---------- scheduled: reminders and expiry ----------

async function runConsultationJobs(now = new Date()) {
  const done = { reminded: 0, expired: 0 };
  const [due] = await pool.query("SELECT id FROM consultationBookings WHERE status = 'CONFIRMED' AND reminderSentAt IS NULL AND startsAt > ? AND startsAt <= ?", [
    now,
    new Date(now.getTime() + DAY),
  ]);
  for (const { id } of due) {
    await withTransaction(async (conn) => {
      const b = await findBooking(conn, id, { forUpdate: true });
      if (b.status !== 'CONFIRMED' || b.reminderSentAt) return;
      await conn.query('UPDATE consultationBookings SET reminderSentAt = ? WHERE id = ?', [now, id]);
      const time = when(asDate(b.startsAt));
      await notify(conn, b.investorId, { category: 'CONSULTATION', title: `Reminder: consultation with ${b.expertName}`, body: `${time}: ${b.topic}`, link: `/consultations/${id}` });
      await notify(conn, b.expertId, { category: 'CONSULTATION', title: `Reminder: consultation with ${b.investorName}`, body: `${time}: ${b.topic}`, link: `/consultations/${id}` });
      done.reminded += 1;
    });
  }
  const [late] = await pool.query("SELECT id FROM consultationBookings WHERE status = 'REQUESTED' AND startsAt <= ?", [now]);
  for (const { id } of late) {
    await withTransaction(async (conn) => {
      const b = await findBooking(conn, id, { forUpdate: true });
      if (b.status !== 'REQUESTED') return;
      await applyMove(conn, b, 'EXPIRED', 'SYSTEM', {});
      done.expired += 1;
    });
  }
  return done;
}

module.exports = {
  listExperts,
  getExpert,
  getMyProfile,
  saveMyProfile,
  mySlots,
  addSlots,
  withdrawSlot,
  book,
  listMine,
  get,
  move,
  listMessages,
  sendMessage,
  runConsultationJobs,
  isExpert: (user) => hasRole(user, 'EXPERT'),
};
