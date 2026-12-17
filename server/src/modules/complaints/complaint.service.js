const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const env = require('../../config/env');
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { recordAudit } = require('../../shared/audit');
const { notify } = require('../../shared/notify');
const { isAdmin } = require('../../shared/roles');
const { toIso, fromDb } = require('../../shared/time');
const rules = require('./complaintRules');

const FILE_DIR = path.join(path.dirname(env.uploadDir), 'complaint-evidence');
const MAX_FILES = 3;
const MAX_OPEN_PER_USER = 5;
const ref = (id) => `C-${String(id).padStart(5, '0')}`;

// Real file type from the first bytes, never from the name or the browser's claim.
const SIGNATURES = [
  { mime: 'application/pdf', ext: 'pdf', test: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  { mime: 'image/png', ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
];

const COLUMNS = `c.*, u.fullName AS userName, u.email AS userEmail, a.fullName AS assigneeName, rv.fullName AS resolverName`;
const FROM = `FROM complaints c JOIN users u ON u.id = c.userId LEFT JOIN users a ON a.id = c.assignedTo LEFT JOIN users rv ON rv.id = c.resolvedBy`;

async function find(db, id, { forUpdate = false } = {}) {
  if (forUpdate) await db.query('SELECT id FROM complaints WHERE id = ? FOR UPDATE', [id]);
  const [rows] = await db.query(`SELECT ${COLUMNS} ${FROM} WHERE c.id = ?`, [id]);
  return rows[0] || null;
}

/** The owner or an administrator; anyone else gets 404 (as if it didn't exist). */
async function getAllowed(db, id, user, opts) {
  const c = await find(db, id, opts);
  if (!c || (c.userId !== user.id && !isAdmin(user))) throw new AppError(404, 'COMPLAINT_NOT_FOUND', `Complaint ${ref(id)} was not found.`);
  return c;
}

const toSummary = (c, { admin = false } = {}) => ({
  id: c.id,
  reference: ref(c.id),
  category: c.category,
  subject: c.subject,
  status: c.status,
  assigneeName: c.assigneeName || null,
  createdAt: toIso(c.createdAt),
  updatedAt: toIso(c.updatedAt),
  resolvedAt: toIso(c.resolvedAt),
  ...(admin ? { userName: c.userName, userEmail: c.userEmail, assignedTo: c.assignedTo } : {}),
});

async function toDetail(c, user) {
  const admin = isAdmin(user);
  const [events] = await pool.query(
    `SELECT e.*, u.fullName AS actorName FROM complaintEvents e LEFT JOIN users u ON u.id = e.actorId WHERE e.complaintId = ? ORDER BY e.id`,
    [c.id],
  );
  const [files] = await pool.query('SELECT * FROM complaintAttachments WHERE complaintId = ? ORDER BY id', [c.id]);
  const owner = c.userId === user.id;
  const resolvedAt = fromDb(c.resolvedAt);
  return {
    ...toSummary(c, { admin }),
    description: c.description,
    relatedLink: c.relatedLink,
    resolution: c.resolution,
    resolverName: c.resolverName || null,
    viewer: owner ? 'OWNER' : 'ADMIN',
    history: events.map((e) => ({
      id: Number(e.id),
      kind: e.kind,
      by: e.actorKind,
      actorName: e.actorName,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      body: e.body,
      at: toIso(e.createdAt),
    })),
    attachments: files.map((f) => ({
      id: f.id,
      originalFileName: f.originalFileName,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      createdAt: toIso(f.createdAt),
      downloadUrl: `${env.apiPrefix}/complaints/${c.id}/attachments/${f.id}/download`,
    })),
    can: {
      comment: rules.canComment(c.status),
      attach: owner && rules.canAttach(c.status) && files.length < MAX_FILES,
      withdraw: owner && ['OPEN', 'IN_PROGRESS'].includes(c.status),
      reopen: owner && c.status === 'RESOLVED' && resolvedAt && Date.now() - resolvedAt <= rules.REOPEN_DAYS * 864e5,
      assign: admin && ['OPEN', 'IN_PROGRESS'].includes(c.status),
      resolve: admin && ['OPEN', 'IN_PROGRESS'].includes(c.status),
    },
  };
}

async function addEvent(conn, complaintId, actor, actorKind, kind, { fromStatus = null, toStatus = null, body = null } = {}) {
  await conn.query('INSERT INTO complaintEvents (complaintId, actorId, actorKind, kind, fromStatus, toStatus, body) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    complaintId,
    actor ? actor.id : null,
    actorKind,
    kind,
    fromStatus,
    toStatus,
    body,
  ]);
}

async function adminIds(conn) {
  const [rows] = await conn.query("SELECT ur.userId FROM userRoles ur JOIN users u ON u.id = ur.userId WHERE ur.roleCode = 'ADMIN' AND u.status = 'ACTIVE'");
  return rows.map((r) => r.userId);
}

/** Who on the FundBridge side should hear about something the complainant did. */
const staffFor = async (conn, c) => (c.assignedTo ? [c.assignedTo] : adminIds(conn));

// ---------- the person filing ----------

async function create(user, body) {
  const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM complaints WHERE userId = ? AND status IN ('OPEN','IN_PROGRESS')", [user.id]);
  if (Number(n) >= MAX_OPEN_PER_USER) throw new AppError(409, 'TOO_MANY_OPEN_COMPLAINTS', `You already have ${MAX_OPEN_PER_USER} open complaints. Wait for an answer or withdraw one.`);
  const id = await withTransaction(async (conn) => {
    const [res] = await conn.query('INSERT INTO complaints (userId, category, subject, description, relatedLink) VALUES (?, ?, ?, ?, ?)', [
      user.id,
      body.category,
      body.subject,
      body.description,
      body.relatedLink || null,
    ]);
    await addEvent(conn, res.insertId, user, 'USER', 'SUBMITTED', { toStatus: 'OPEN' });
    await notify(conn, (await adminIds(conn)).filter((x) => x !== user.id), {
      category: 'COMPLAINT',
      title: `New complaint ${ref(res.insertId)}`,
      body: `${user.fullName}: ${body.subject}`,
      link: `/admin/complaints/${res.insertId}`,
    });
    return res.insertId;
  });
  return toDetail(await find(pool, id), user);
}

async function listMine(user) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE c.userId = ? ORDER BY c.updatedAt DESC, c.id DESC`, [user.id]);
  return rows.map((c) => toSummary(c));
}

const get = async (id, user) => toDetail(await getAllowed(pool, id, user), user);

async function comment(id, user, text) {
  await withTransaction(async (conn) => {
    const c = await getAllowed(conn, id, user, { forUpdate: true });
    if (!rules.canComment(c.status)) throw new AppError(409, 'COMPLAINT_CLOSED', 'This complaint is closed for comments.');
    const asAdmin = c.userId !== user.id;
    await addEvent(conn, id, user, asAdmin ? 'ADMIN' : 'USER', 'COMMENT', { body: text });
    await conn.query('UPDATE complaints SET updatedAt = CURRENT_TIMESTAMP WHERE id = ?', [id]);
    if (asAdmin) {
      await notify(conn, c.userId, { category: 'COMPLAINT', title: `Reply on your complaint ${ref(id)}`, body: text.slice(0, 200), link: `/complaints/${id}` });
    } else {
      await notify(conn, await staffFor(conn, c), { category: 'COMPLAINT', title: `${user.fullName} replied on ${ref(id)}`, body: text.slice(0, 200), link: `/admin/complaints/${id}` });
    }
  });
  return get(id, user);
}

async function move(id, user, to, text, ip) {
  await withTransaction(async (conn) => {
    const c = await getAllowed(conn, id, user, { forUpdate: true });
    const who = c.userId === user.id ? 'OWNER' : 'ADMIN';
    const check = rules.checkComplaintMove(c.status, to, who, text, { resolvedAt: fromDb(c.resolvedAt) });
    if (!check.ok) throw new AppError(check.status, check.code, check.message);
    const { event } = check.transition;
    const set = { status: to };
    if (event === 'RESOLVED') Object.assign(set, { resolution: text.trim(), resolvedBy: user.id, resolvedAt: new Date() });
    if (event === 'REOPENED') Object.assign(set, { resolvedAt: null, resolvedBy: null });
    const keys = Object.keys(set);
    await conn.query(`UPDATE complaints SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map((k) => set[k]), id]);
    await addEvent(conn, id, user, who === 'OWNER' ? 'USER' : 'ADMIN', event, { fromStatus: c.status, toStatus: to, body: text ? text.trim() : null });

    if (event === 'RESOLVED') {
      await recordAudit(conn, { actor: user, action: 'COMPLAINT_RESOLVED', targetType: 'COMPLAINT', targetId: id, ip, metadata: { reference: ref(id), before: { status: c.status }, after: { status: to }, resolution: text.trim() } });
      await notify(conn, c.userId, { category: 'COMPLAINT', title: `Your complaint ${ref(id)} was resolved`, body: text.trim().slice(0, 200), link: `/complaints/${id}` });
    } else if (event === 'REOPENED') {
      await notify(conn, await staffFor(conn, c), { category: 'COMPLAINT', title: `${ref(id)} was reopened`, body: text.trim().slice(0, 200), link: `/admin/complaints/${id}` });
    } else if (event === 'WITHDRAWN') {
      await notify(conn, c.assignedTo ? [c.assignedTo] : [], { category: 'COMPLAINT', title: `${ref(id)} was withdrawn`, body: c.subject, link: `/admin/complaints/${id}` });
    }
  });
  return get(id, user);
}

/** An administrator takes a complaint (or gives it to another administrator). OPEN becomes IN_PROGRESS. */
async function assign(id, actor, assigneeId, ip) {
  const targetId = assigneeId || actor.id;
  const [[assignee]] = await pool.query(
    "SELECT u.id, u.fullName FROM users u JOIN userRoles ur ON ur.userId = u.id AND ur.roleCode = 'ADMIN' WHERE u.id = ? AND u.status = 'ACTIVE'",
    [targetId],
  );
  if (!assignee) throw new AppError(422, 'NOT_AN_ADMIN', 'Complaints can only be assigned to an active administrator.', [{ field: 'assigneeId', message: 'Choose an administrator.' }]);
  await withTransaction(async (conn) => {
    const c = await find(conn, id, { forUpdate: true });
    if (!c) throw new AppError(404, 'COMPLAINT_NOT_FOUND', `Complaint ${ref(id)} was not found.`);
    if (!['OPEN', 'IN_PROGRESS'].includes(c.status)) throw new AppError(409, 'COMPLAINT_CLOSED', `A ${c.status.toLowerCase().replace('_', ' ')} complaint can't be assigned.`);
    if (c.status === 'OPEN') {
      const check = rules.checkComplaintMove('OPEN', 'IN_PROGRESS', 'ADMIN');
      if (!check.ok) throw new AppError(check.status, check.code, check.message);
    }
    await conn.query("UPDATE complaints SET assignedTo = ?, status = 'IN_PROGRESS' WHERE id = ?", [assignee.id, id]);
    await addEvent(conn, id, actor, 'ADMIN', 'ASSIGNED', { fromStatus: c.status, toStatus: 'IN_PROGRESS', body: `Assigned to ${assignee.fullName}` });
    await recordAudit(conn, {
      actor,
      action: 'COMPLAINT_ASSIGNED',
      targetType: 'COMPLAINT',
      targetId: id,
      ip,
      metadata: { reference: ref(id), before: { status: c.status, assignedTo: c.assignedTo }, after: { status: 'IN_PROGRESS', assignedTo: assignee.id } },
    });
    if (c.status === 'OPEN') {
      await notify(conn, c.userId, { category: 'COMPLAINT', title: `Your complaint ${ref(id)} is being handled`, body: `${assignee.fullName} from FundBridge is looking into it.`, link: `/complaints/${id}` });
    }
    if (assignee.id !== actor.id) {
      await notify(conn, assignee.id, { category: 'COMPLAINT', title: `${ref(id)} was assigned to you`, body: c.subject, link: `/admin/complaints/${id}` });
    }
  });
  return get(id, actor);
}

// ---------- evidence files ----------

async function addAttachment(id, user, file) {
  if (!file) throw new AppError(400, 'FILE_REQUIRED', 'Attach a file in a field named "file".');
  const sig = SIGNATURES.find((s) => file.buffer.length > 8 && s.test(file.buffer));
  if (!sig) throw new AppError(400, 'INVALID_FILE_TYPE', 'Only PDF, PNG and JPEG files are accepted, and the file must really be one of them.');
  const stored = `${crypto.randomUUID()}.${sig.ext}`;
  const filePath = path.join(FILE_DIR, stored);
  await fs.mkdir(FILE_DIR, { recursive: true });
  let written = false;
  try {
    await withTransaction(async (conn) => {
      const c = await getAllowed(conn, id, user, { forUpdate: true });
      if (c.userId !== user.id) throw new AppError(403, 'OWNER_ONLY', 'Only the person who filed the complaint can attach evidence.');
      if (!rules.canAttach(c.status)) throw new AppError(409, 'COMPLAINT_CLOSED', 'Evidence can be added while the complaint is open or in progress.');
      const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM complaintAttachments WHERE complaintId = ?', [id]);
      if (Number(n) >= MAX_FILES) throw new AppError(409, 'TOO_MANY_FILES', `A complaint can have at most ${MAX_FILES} files.`);
      await fs.writeFile(filePath, file.buffer, { flag: 'wx' });
      written = true;
      const name = (file.originalname || `evidence.${sig.ext}`).replace(/[^\w.\- ]+/g, '_').slice(0, 200);
      await conn.query('INSERT INTO complaintAttachments (complaintId, storedFileName, originalFileName, mimeType, sizeBytes, uploadedBy) VALUES (?, ?, ?, ?, ?, ?)', [
        id,
        stored,
        name,
        sig.mime,
        file.size,
        user.id,
      ]);
      await addEvent(conn, id, user, 'USER', 'ATTACHMENT', { body: name });
    });
  } catch (err) {
    if (written) await fs.rm(filePath, { force: true });
    throw err;
  }
  return get(id, user);
}

async function getAttachment(id, attId, user) {
  await getAllowed(pool, id, user);
  const [[f]] = await pool.query('SELECT * FROM complaintAttachments WHERE complaintId = ? AND id = ?', [id, attId]);
  if (!f) throw new AppError(404, 'FILE_NOT_FOUND', 'File not found.');
  return { filePath: path.join(FILE_DIR, f.storedFileName), file: f };
}

// ---------- administrators ----------

async function adminList(user, q) {
  const where = [];
  const params = [];
  if (q.status) {
    where.push('c.status = ?');
    params.push(q.status);
  }
  if (q.assigned === 'me') {
    where.push('c.assignedTo = ?');
    params.push(user.id);
  } else if (q.assigned === 'unassigned') where.push('c.assignedTo IS NULL');
  if (q.category) {
    where.push('c.category = ?');
    params.push(q.category);
  }
  const sql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} ${sql} ORDER BY FIELD(c.status, 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'WITHDRAWN'), c.createdAt LIMIT 200`, params);
  const [counts] = await pool.query('SELECT status, COUNT(*) AS n FROM complaints GROUP BY status');
  return { data: rows.map((c) => toSummary(c, { admin: true })), meta: { counts: Object.fromEntries(counts.map((r) => [r.status, Number(r.n)])) } };
}

async function assignees() {
  const [rows] = await pool.query("SELECT u.id, u.fullName FROM users u JOIN userRoles ur ON ur.userId = u.id AND ur.roleCode = 'ADMIN' WHERE u.status = 'ACTIVE' ORDER BY u.fullName");
  return rows;
}

module.exports = { create, listMine, get, comment, move, assign, addAttachment, getAttachment, adminList, assignees, ref, MAX_FILES };
