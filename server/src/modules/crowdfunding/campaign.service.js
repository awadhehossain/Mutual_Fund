const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const env = require('../../config/env');
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { todayInAppTimezone } = require('../../utils/http');
const { recordAudit } = require('../../shared/audit');
const { notify } = require('../../shared/notify');
const { isAdmin } = require('../../shared/roles');
const { toIso } = require('../../shared/time');
const { crowdfundingLimits, getSettings } = require('../../shared/settings');
const repo = require('./campaign.repository');
const sm = require('./campaignStateMachine');
const { contributionProblem, reachesTarget } = require('./contributionRules');

const DOC_DIR = path.join(path.dirname(env.uploadDir), 'campaign-documents');

// Money is compared in paisa (whole numbers) so 0.1 + 0.2 problems can't happen.
const paisa = (v) => Math.round(Number(v) * 100);
const taka = (p) => (p / 100).toFixed(2);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

// ---------- shapes sent to the client ----------

function toCard(k) {
  const target = k.targetAmountBdt ? paisa(k.targetAmountBdt) : null;
  const raised = paisa(k.raisedBdt);
  const today = todayInAppTimezone();
  return {
    id: k.id,
    title: k.title,
    categoryCode: k.categoryCode,
    categoryName: k.categoryName,
    summary: k.summary,
    district: k.district,
    targetAmountBdt: k.targetAmountBdt,
    raisedBdt: taka(raised),
    progressPct: target ? Math.round((raised / target) * 1000) / 10 : 0,
    contributorCount: Number(k.contributorCount),
    startDate: k.startDate,
    endDate: k.endDate,
    daysLeft: k.status === 'OPEN' && k.endDate ? Math.max(0, daysBetween(today, k.endDate)) : null,
    status: k.status,
    organizationName: k.organizationName || null,
    dataProvenance: k.dataProvenance,
    updatedAt: toIso(k.updatedAt),
  };
}

const toDocument = (d) => ({
  id: d.id,
  title: d.title,
  docType: d.docType,
  originalFileName: d.originalFileName,
  sizeBytes: d.sizeBytes,
  createdAt: toIso(d.createdAt),
  downloadUrl: `${env.apiPrefix}/campaigns/${d.campaignId}/documents/${d.id}/download`,
});

/** owner, admin, or the public. */
function roleOf(user, k) {
  if (user && isAdmin(user)) return 'ADMIN';
  if (user && k.organizerId === user.id) return 'OWNER';
  return 'PUBLIC';
}

function actorKindsOf(user, k) {
  const kinds = [];
  if (user && k.organizerId === user.id) kinds.push('OWNER');
  if (user && isAdmin(user)) kinds.push('ADMIN');
  return kinds;
}

async function toDetail(k, user) {
  const viewer = roleOf(user, k);
  const [documents, updates, history] = await Promise.all([repo.listDocuments(pool, k.id), repo.listUpdates(pool, k.id), repo.listHistory(pool, k.id)]);
  const detail = {
    ...toCard(k),
    description: k.description,
    useOfFunds: k.useOfFunds,
    returnModel: k.returnModel,
    riskDisclosure: k.riskDisclosure,
    organizerName: k.organizerName,
    openedAt: toIso(k.openedAt),
    closedAt: toIso(k.closedAt),
    finalMilestoneAt: toIso(k.finalMilestoneAt),
    finalMilestoneNote: k.finalMilestoneNote,
    documents: documents.map(toDocument),
    updates: updates.map((u) => ({ id: u.id, title: u.title, body: u.body, createdAt: toIso(u.createdAt) })),
    history: history
      .filter((h) => viewer !== 'PUBLIC' || sm.DISCOVERY_STATUSES.includes(h.toStatus) || h.toStatus === 'SUSPENDED')
      .map((h) => ({
        from: h.fromStatus,
        to: h.toStatus,
        by: h.actorKind,
        actorName: viewer === 'PUBLIC' ? null : h.actorName,
        comment: viewer === 'PUBLIC' ? null : h.comment,
        at: toIso(h.createdAt),
      })),
    viewer,
  };
  if (viewer !== 'PUBLIC') {
    detail.reviewComment = k.reviewComment;
    detail.submittedAt = toIso(k.submittedAt);
    detail.editable = viewer === 'OWNER' && sm.EDITABLE_STATUSES.includes(k.status);
    detail.allowedMoves = sm.allowedMoves(k.status, actorKindsOf(user, k));
    // Organizers see totals only, never who contributed.
    const s = await repo.contributionSummary(pool, k.id);
    detail.contributionSummary = {
      contributions: Number(s.contributions),
      contributors: Number(s.contributors),
      totalBdt: taka(paisa(s.totalBdt)),
      averageBdt: taka(paisa(s.averageBdt)),
    };
  }
  return detail;
}

/** 404 for campaigns the user may not see (drafts of others look the same as missing ones). */
async function getVisible(id, user, db = pool, opts = {}) {
  const k = await repo.findById(db, id, opts);
  if (!k) throw new AppError(404, 'CAMPAIGN_NOT_FOUND', `Campaign ${id} was not found.`);
  if (!sm.isPubliclyVisible(k) && roleOf(user, k) === 'PUBLIC') {
    throw new AppError(404, 'CAMPAIGN_NOT_FOUND', `Campaign ${id} was not found.`);
  }
  return k;
}

/** The owner, for changes. Another organizer's campaign answers 403 NOT_YOUR_CAMPAIGN. */
async function getOwned(id, user, db = pool, opts = {}) {
  const k = await repo.findById(db, id, opts);
  if (!k) throw new AppError(404, 'CAMPAIGN_NOT_FOUND', `Campaign ${id} was not found.`);
  if (k.organizerId !== user.id) throw new AppError(403, 'NOT_YOUR_CAMPAIGN', 'Only the organizer who created this campaign can change it.');
  return k;
}

function assertEditable(k) {
  if (!sm.EDITABLE_STATUSES.includes(k.status)) {
    throw new AppError(409, 'CAMPAIGN_LOCKED', `A ${k.status.toLowerCase().replace('_', ' ')} campaign can't be edited. Changes are possible in draft or after changes are requested.`);
  }
}

// ---------- discovery ----------

async function listPublic(q) {
  const statuses = q.status ? [q.status] : ['OPEN'];
  const { total, rows } = await repo.list(pool, { ...q, statuses });
  return { data: rows.map(toCard), meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) } };
}

async function getCampaign(id, user) {
  return toDetail(await getVisible(id, user), user);
}

const listCategories = async () => (await repo.listCategories(pool)).map((c) => ({ ...c, openCount: Number(c.openCount) }));

// ---------- organizer ----------

async function getOrganizerProfile(user) {
  const p = await repo.findOrganizerProfile(pool, user.id);
  return p ? { organizationName: p.organizationName, about: p.about, website: p.website, district: p.district } : null;
}

async function saveOrganizerProfile(user, body) {
  await repo.upsertOrganizerProfile(pool, user.id, body);
  return getOrganizerProfile(user);
}

async function listMine(user, q) {
  const { total, rows } = await repo.list(pool, { statuses: sm.STATUSES, organizerId: user.id, sort: 'updated', page: q.page, limit: q.limit });
  return { data: rows.map(toCard), meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) } };
}

function checkDates(body, limits, fields) {
  const today = todayInAppTimezone();
  if (body.startDate && body.endDate && body.endDate < body.startDate) fields.push({ field: 'endDate', message: 'The deadline must be after the start date.' });
  if (body.startDate && body.endDate && daysBetween(body.startDate, body.endDate) > limits.maxCampaignDays) {
    fields.push({ field: 'endDate', message: `A campaign can run for at most ${limits.maxCampaignDays} days.` });
  }
  if (body.endDate && body.endDate <= today) fields.push({ field: 'endDate', message: 'The deadline must be in the future.' });
}

async function createCampaign(user, body) {
  const fields = [];
  checkDates(body, await crowdfundingLimits(), fields);
  if (fields.length) throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', fields);
  const id = await withTransaction(async (conn) => {
    const newId = await repo.insert(conn, user.id, body);
    await repo.insertHistory(conn, { campaignId: newId, fromStatus: null, toStatus: 'DRAFT', actorId: user.id, actorKind: 'OWNER', comment: null });
    return newId;
  });
  return getCampaign(id, user);
}

async function updateCampaign(id, user, body) {
  const k = await getOwned(id, user);
  assertEditable(k);
  const fields = [];
  checkDates({ startDate: k.startDate, endDate: k.endDate, ...body }, await crowdfundingLimits(), fields);
  if (fields.length) throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', fields);
  await repo.update(pool, id, body);
  return getCampaign(id, user);
}

/** What still blocks a submission, as field errors (empty = ready). */
async function readinessProblems(k) {
  const problems = [];
  const need = [
    ['title', 'Add a title.'],
    ['categoryCode', 'Choose a category.'],
    ['summary', 'Write a one-line summary.'],
    ['description', 'Describe the project.'],
    ['useOfFunds', 'Explain how the money would be used.'],
    ['riskDisclosure', 'Describe the risks for investors.'],
    ['district', 'Say where the project is.'],
    ['targetAmountBdt', 'Set a funding target.'],
    ['startDate', 'Choose a start date.'],
    ['endDate', 'Choose a deadline.'],
  ];
  for (const [key, message] of need) if (k[key] === null || k[key] === undefined || k[key] === '') problems.push({ field: key, message });
  if (Number(k.documentCount) === 0) problems.push({ field: 'documents', message: 'Attach at least one document, such as the project proposal.' });
  if (!k.organizationName) problems.push({ field: 'organizerProfile', message: 'Fill in your organizer profile (organization name) first.' });
  checkDates(k, await crowdfundingLimits(), problems);
  return problems;
}

async function uploadDocument(id, file, body, user) {
  const k = await getOwned(id, user);
  assertEditable(k);
  if (!file) throw new AppError(400, 'FILE_REQUIRED', 'Attach a PDF file in a field named "file".');
  if (file.buffer.length < 5 || file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'Only PDF files are allowed. This file is not a real PDF.');
  }
  const storedFileName = `${crypto.randomUUID()}.pdf`;
  const filePath = path.join(DOC_DIR, storedFileName);
  await fs.mkdir(DOC_DIR, { recursive: true });
  await fs.writeFile(filePath, file.buffer, { flag: 'wx' });
  try {
    const docId = await repo.insertDocument(pool, {
      campaignId: id,
      title: body.title,
      docType: body.docType,
      storedFileName,
      originalFileName: (file.originalname || 'document.pdf').replace(/[^\w.\- ]+/g, '_').slice(0, 200),
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      uploadedBy: user.id,
    });
    return toDocument(await repo.findDocument(pool, id, docId));
  } catch (err) {
    await fs.rm(filePath, { force: true });
    throw err;
  }
}

async function deleteDocument(id, docId, user) {
  const k = await getOwned(id, user);
  assertEditable(k);
  const d = await repo.findDocument(pool, id, docId);
  if (!d) throw new AppError(404, 'DOCUMENT_NOT_FOUND', `Document ${docId} was not found.`);
  await repo.deleteDocument(pool, docId);
  await fs.rm(path.join(DOC_DIR, d.storedFileName), { force: true });
  return { deletedId: docId };
}

async function getDocumentFile(id, docId, user) {
  await getVisible(id, user);
  const d = await repo.findDocument(pool, id, docId);
  if (!d) throw new AppError(404, 'DOCUMENT_NOT_FOUND', `Document ${docId} was not found.`);
  const filePath = path.join(DOC_DIR, d.storedFileName);
  try {
    await fs.access(filePath);
  } catch {
    throw new AppError(404, 'FILE_MISSING', 'The file for this document is missing on the server.');
  }
  return { filePath, doc: d };
}

async function postUpdate(id, user, body) {
  const k = await getOwned(id, user);
  if (!sm.UPDATABLE_STATUSES.includes(k.status)) {
    throw new AppError(409, 'UPDATES_NOT_ALLOWED', 'Updates can be posted once the campaign has been approved.');
  }
  await withTransaction(async (conn) => {
    await repo.insertUpdate(conn, { campaignId: id, authorId: user.id, ...body });
    const [rows] = await conn.query("SELECT DISTINCT investorId FROM contributions WHERE campaignId = ? AND status = 'VALID'", [id]);
    await notify(conn, rows.map((r) => r.investorId), { category: 'CAMPAIGN_UPDATE', title: `Update: ${k.title}`.slice(0, 150), body: body.title, link: `/campaigns/${id}` });
  });
  return getCampaign(id, user);
}

async function markFinalMilestone(id, user, note) {
  const k = await getOwned(id, user);
  if (k.status !== 'FUNDED') throw new AppError(409, 'NOT_FUNDED', 'Only a funded campaign can mark its final milestone.');
  if (k.finalMilestoneAt) throw new AppError(409, 'ALREADY_MARKED', 'The final milestone is already marked.');
  await withTransaction(async (conn) => {
    await repo.setStatus(conn, id, 'FUNDED', { finalMilestoneAt: new Date(), finalMilestoneNote: note });
    await recordAudit(conn, { actor: user, action: 'CAMPAIGN_FINAL_MILESTONE', targetType: 'CAMPAIGN', targetId: id, metadata: { title: k.title, note } });
  });
  return getCampaign(id, user);
}

// ---------- status changes (the only way a status changes) ----------

/**
 * Applies one move from the transition table inside an open transaction (the campaign row is
 * locked by the caller). actor = a user, or null for the system job.
 */
async function applyTransition(conn, k, to, { actor, actorKinds, comment = null, ip = null }) {
  const check = sm.checkTransition(k.status, to, actorKinds, comment);
  if (!check.ok) throw new AppError(check.status, check.code, check.message);
  const { transition } = check;

  if (transition.requires === 'READY_FOR_REVIEW') {
    const problems = await readinessProblems(k);
    if (problems.length) throw new AppError(422, 'CAMPAIGN_INCOMPLETE', 'Finish these before submitting the campaign for review.', problems);
  }
  if (transition.requires === 'FINAL_MILESTONE' && !k.finalMilestoneAt) {
    throw new AppError(422, 'FINAL_MILESTONE_NOT_MARKED', 'The organizer has not marked the final milestone yet.');
  }
  if (to === 'OPEN' && k.endDate && k.endDate < todayInAppTimezone()) {
    throw new AppError(422, 'DEADLINE_PASSED', 'The deadline has passed, so the campaign cannot open.');
  }

  const now = new Date();
  const extra = {};
  if (to === 'SUBMITTED') extra.submittedAt = now;
  if (to === 'OPEN' && !k.openedAt) extra.openedAt = now;
  if (['FUNDED', 'UNSUCCESSFUL', 'CANCELLED', 'REJECTED'].includes(to)) extra.closedAt = now;
  if (comment && actorKinds.includes('ADMIN')) extra.reviewComment = comment;
  await repo.setStatus(conn, k.id, to, extra);

  // Who contributed, before any reversal (for their notifications below).
  const [contributors] = ['FUNDED', 'UNSUCCESSFUL', 'SUSPENDED', 'CANCELLED', 'COMPLETED', 'OPEN'].includes(to)
    ? await conn.query("SELECT DISTINCT investorId FROM contributions WHERE campaignId = ? AND status = 'VALID'", [k.id])
    : [[]];
  let reversed = 0;
  if (to === 'CANCELLED') reversed = await repo.reverseContributions(conn, k.id); // simulated: no money to return

  const kind = actorKinds.includes('ADMIN') ? 'ADMIN' : actorKinds.includes('OWNER') ? 'OWNER' : 'SYSTEM';
  await repo.insertHistory(conn, { campaignId: k.id, fromStatus: k.status, toStatus: to, actorId: actor ? actor.id : null, actorKind: kind, comment });
  await recordAudit(conn, {
    actor,
    action: 'CAMPAIGN_STATUS_CHANGED',
    targetType: 'CAMPAIGN',
    targetId: k.id,
    ip,
    metadata: {
      title: k.title,
      by: kind,
      before: { status: k.status },
      after: { status: to },
      comment,
      ...(kind === 'SYSTEM' ? { raisedBdt: k.raisedBdt, targetAmountBdt: k.targetAmountBdt } : {}),
      ...(reversed ? { reversedContributions: reversed } : {}),
    },
  });
  await notifyCampaignMove(conn, k, to, kind, comment, contributors.map((r) => r.investorId));
}

const MOVE_TEXT = {
  UNDER_REVIEW: ['Review started', 'An administrator has started reviewing your campaign.'],
  CHANGES_REQUESTED: ['Changes requested', null],
  APPROVED: ['Campaign approved', 'It is now public and opens on its start date.'],
  REJECTED: ['Campaign not approved', null],
  OPEN: ['Campaign is open', 'Investors can now record contributions.'],
  FUNDED: ['Target reached', 'The campaign reached its target (simulated: no money moves).'],
  UNSUCCESSFUL: ['Deadline passed below target', 'Under the all-or-nothing rule, nothing is released.'],
  SUSPENDED: ['Campaign paused', null],
  COMPLETED: ['Campaign completed', 'FundBridge marked the campaign completed.'],
  CANCELLED: ['Campaign cancelled', null],
};

/** The organizer hears about every move they didn't make; contributors hear about outcomes. */
async function notifyCampaignMove(conn, k, to, kind, comment, contributorIds) {
  const [title, text] = MOVE_TEXT[to] || [];
  if (to === 'SUBMITTED') {
    const [admins] = await conn.query("SELECT ur.userId FROM userRoles ur JOIN users u ON u.id = ur.userId WHERE ur.roleCode = 'ADMIN' AND u.status = 'ACTIVE'");
    await notify(conn, admins.map((a) => a.userId), { category: 'CAMPAIGN', title: 'Campaign waiting for review', body: k.title, link: `/admin/campaigns?focus=${k.id}` });
    return;
  }
  if (!title) return;
  if (kind !== 'OWNER') {
    await notify(conn, k.organizerId, { category: 'CAMPAIGN', title: `${title}: ${k.title}`.slice(0, 150), body: comment || text, link: `/organizer/campaigns/${k.id}` });
  }
  if (['FUNDED', 'UNSUCCESSFUL', 'SUSPENDED', 'CANCELLED', 'COMPLETED', 'OPEN'].includes(to) && contributorIds.length) {
    if (to === 'OPEN' && k.status !== 'SUSPENDED') return; // only "resumed" matters to people who already contributed
    const body = to === 'CANCELLED' ? 'Your simulated contributions were reversed.' : to === 'OPEN' ? 'The campaign was resumed.' : text || comment;
    await notify(conn, contributorIds, { category: 'CAMPAIGN', title: `${to === 'OPEN' ? 'Campaign resumed' : title}: ${k.title}`.slice(0, 150), body, link: `/campaigns/${k.id}` });
  }
}

async function transition(id, to, comment, user, ip) {
  await withTransaction(async (conn) => {
    const k = await repo.findById(conn, id, { forUpdate: true });
    if (!k) throw new AppError(404, 'CAMPAIGN_NOT_FOUND', `Campaign ${id} was not found.`);
    const kinds = actorKindsOf(user, k);
    if (!kinds.length) throw new AppError(403, 'NOT_YOUR_CAMPAIGN', 'Only the organizer who owns this campaign or an administrator can change its status.');
    await applyTransition(conn, k, to, { actor: user, actorKinds: kinds, comment: comment || null, ip });
  });
  return getCampaign(id, user);
}

/** The scheduled job: opens approved campaigns on their start date and closes campaigns after their deadline. */
async function runScheduledJobs() {
  const today = todayInAppTimezone();
  const { toOpen, toClose } = await repo.findDue(pool, today);
  const done = { opened: [], funded: [], unsuccessful: [] };
  for (const id of toOpen) {
    await withTransaction(async (conn) => {
      const k = await repo.findById(conn, id, { forUpdate: true });
      if (k.status !== 'APPROVED') return;
      await applyTransition(conn, k, 'OPEN', { actor: null, actorKinds: ['SYSTEM'] });
      done.opened.push(id);
    });
  }
  for (const id of toClose) {
    await withTransaction(async (conn) => {
      const k = await repo.findById(conn, id, { forUpdate: true });
      if (k.status !== 'OPEN') return;
      const to = paisa(k.raisedBdt) >= paisa(k.targetAmountBdt) ? 'FUNDED' : 'UNSUCCESSFUL';
      await applyTransition(conn, k, to, { actor: null, actorKinds: ['SYSTEM'] });
      done[to === 'FUNDED' ? 'funded' : 'unsuccessful'].push(id);
    });
  }
  return done;
}

// ---------- simulated contributions ----------

async function contribute(id, amountBdt, idempotencyKey, user) {
  const amount = paisa(amountBdt);
  const findReplay = async (db) => {
    if (!idempotencyKey) return null;
    const existing = await repo.findByIdempotencyKey(db, user.id, idempotencyKey);
    if (!existing) return null;
    if (existing.campaignId !== id || paisa(existing.amountBdt) !== amount) {
      throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'This request key was already used for a different contribution.');
    }
    return existing;
  };

  try {
    return await withTransaction(async (conn) => {
      // Take the campaign row lock FIRST. Under REPEATABLE READ the transaction's snapshot starts at
      // its first plain read, so every read below must come after the lock to see the latest totals.
      const k = await getVisible(id, user, conn, { forUpdate: true }); // one contribution at a time per campaign
      const replay = await findReplay(conn);
      if (replay) return { replayed: true, contributionId: replay.id };
      if (k.status !== 'OPEN') throw new AppError(409, 'CAMPAIGN_NOT_OPEN', 'This campaign is not open for contributions.');
      if (k.endDate < todayInAppTimezone()) throw new AppError(409, 'CAMPAIGN_CLOSED', 'The deadline for this campaign has passed.');
      if (k.organizerId === user.id) throw new AppError(403, 'OWN_CAMPAIGN', 'You cannot contribute to your own campaign.');

      const limits = await crowdfundingLimits(conn);
      const raised = paisa(await repo.raisedOf(conn, id)); // summed from the records, inside the lock
      const target = paisa(k.targetAmountBdt);
      const investorTotal = limits.perInvestorCapBdt === null ? 0 : paisa(await repo.investorTotal(conn, id, user.id));
      const problem = contributionProblem({ amount, limits, raised, target, investorTotal });
      if (problem) throw new AppError(422, problem.code, problem.message, [{ field: 'amountBdt', message: problem.fieldMessage }]);

      const contributionId = await repo.insertContribution(conn, { campaignId: id, investorId: user.id, amountBdt: taka(amount), idempotencyKey: idempotencyKey || null });
      await notify(conn, user.id, {
        category: 'CONTRIBUTION',
        title: 'Contribution recorded',
        body: `Tk ${taka(amount)} to ${k.title}. Simulated: no money was moved.`,
        link: `/campaigns/${id}`,
      });
      let funded = false;
      if (reachesTarget({ amount, raised, target })) {
        const fresh = await repo.findById(conn, id);
        await applyTransition(conn, fresh, 'FUNDED', { actor: null, actorKinds: ['SYSTEM'] });
        funded = true;
      }
      return { replayed: false, contributionId, funded };
    }).then(async (r) => {
      const c = await repo.findContribution(pool, r.contributionId);
      const k = await repo.findById(pool, id);
      return {
        contribution: { id: Number(c.id), campaignId: c.campaignId, amountBdt: c.amountBdt, status: c.status, createdAt: toIso(c.createdAt), dataProvenance: c.dataProvenance },
        campaign: toCard(k),
        replayed: r.replayed,
        funded: Boolean(r.funded),
        message: r.funded
          ? 'Simulated contribution recorded. This campaign has reached its target. No money was moved.'
          : 'Simulated contribution recorded. No money was moved.',
      };
    });
  } catch (err) {
    // Two identical requests at the same moment: the second hits the unique key; answer with the first.
    if (err.code === 'ER_DUP_ENTRY' && idempotencyKey) {
      const existing = await findReplay(pool);
      if (existing) return contribute(id, amountBdt, idempotencyKey, user);
    }
    throw err;
  }
}

async function myContributions(user) {
  const rows = await repo.listMyContributions(pool, user.id);
  const valid = rows.filter((r) => r.status === 'VALID');
  return {
    totalBdt: taka(valid.reduce((s, r) => s + paisa(r.amountBdt), 0)),
    campaigns: new Set(valid.map((r) => r.campaignId)).size,
    items: rows.map((r) => ({
      id: Number(r.id),
      campaignId: r.campaignId,
      campaignTitle: r.campaignTitle,
      campaignStatus: r.campaignStatus,
      endDate: r.endDate,
      progressPct: r.targetAmountBdt ? Math.round((paisa(r.raisedBdt) / paisa(r.targetAmountBdt)) * 1000) / 10 : 0,
      amountBdt: r.amountBdt,
      status: r.status,
      dataProvenance: r.dataProvenance,
      createdAt: toIso(r.createdAt),
    })),
  };
}

// ---------- administrators ----------

async function adminList(q) {
  const statuses = q.status ? [q.status] : sm.STATUSES;
  const { total, rows } = await repo.list(pool, { statuses, search: q.search, sort: 'updated', page: q.page, limit: q.limit });
  const counts = await repo.countByStatus(pool);
  return {
    data: rows.map((k) => ({ ...toCard(k), submittedAt: toIso(k.submittedAt), reviewComment: k.reviewComment, allowedMoves: sm.allowedMoves(k.status, ['ADMIN']), finalMilestoneAt: toIso(k.finalMilestoneAt) })),
    meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit), counts },
  };
}

async function getAdminSettings() {
  const { rows } = await getSettings(pool, 'crowdfunding.');
  return rows.map((r) => ({
    key: r.settingKey,
    value: typeof r.settingValue === 'string' ? JSON.parse(r.settingValue) : r.settingValue,
    description: r.description,
    updatedAt: toIso(r.updatedAt),
  }));
}

async function updateAdminSettings(body, user, ip) {
  const before = await crowdfundingLimits();
  const next = { ...before, ...body };
  const fields = [];
  if (next.minContributionBdt > next.maxContributionBdt) fields.push({ field: 'minContributionBdt', message: 'Must not be more than the largest contribution.' });
  if (next.perInvestorCapBdt !== null && next.perInvestorCapBdt < next.minContributionBdt) {
    fields.push({ field: 'perInvestorCapBdt', message: 'Must be at least the smallest contribution.' });
  }
  if (fields.length) throw new AppError(400, 'VALIDATION_ERROR', 'Some settings are invalid.', fields);
  const changed = Object.keys(body).filter((k) => before[k] !== next[k]);
  if (!changed.length) return getAdminSettings();
  await withTransaction(async (conn) => {
    for (const k of changed) {
      await conn.query('UPDATE systemSettings SET settingValue = ?, updatedBy = ? WHERE settingKey = ?', [JSON.stringify(next[k]), user.id, `crowdfunding.${k}`]);
    }
    await recordAudit(conn, {
      actor: user,
      action: 'SETTINGS_CHANGED',
      targetType: 'SETTINGS',
      targetId: 'crowdfunding',
      ip,
      metadata: { before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, next[k]])) },
    });
  });
  return getAdminSettings();
}

module.exports = {
  listPublic,
  getCampaign,
  listCategories,
  getOrganizerProfile,
  saveOrganizerProfile,
  listMine,
  createCampaign,
  updateCampaign,
  uploadDocument,
  deleteDocument,
  getDocumentFile,
  postUpdate,
  markFinalMilestone,
  transition,
  runScheduledJobs,
  contribute,
  myContributions,
  adminList,
  getAdminSettings,
  updateAdminSettings,
  limits: crowdfundingLimits,
};
