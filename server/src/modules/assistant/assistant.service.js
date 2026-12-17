/**
 * The assistant, seen from the backend: checks who may ask about what, sends the AI service only the
 * material it needs (document keys the user may see, public fund data, or allocation percentages),
 * and keeps the conversation. The AI service never sees user ids, names or emails.
 */
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { hasRole } = require('../../shared/roles');
const { toIso } = require('../../shared/time');
const funds = require('../funds/fund.service');
const fundManagement = require('../funds/fund.management');
const campaigns = require('../crowdfunding/campaign.service');
const portfolio = require('../portfolio/portfolio.service');
const ai = require('./aiClient');
const indexer = require('./indexer');

const HISTORY_TURNS = 6;

// ---------- material for each scope ----------

const money = (v) => (v === null || v === undefined ? null : `Tk ${Number(v).toLocaleString('en-US', { maximumFractionDigits: 4 })}`);

async function fundMaterial(fundId, user) {
  const f = await funds.getFundDetail(fundId, user); // 404 if the user may not see it
  const perf = await funds.getPerformance(fundId, user).catch(() => null);
  const dividends = await fundManagement.listDividends(fundId, user).catch(() => []);
  const sample = f.dataProvenance === 'SAMPLE' ? 'sample data' : null;
  const fields = {};
  const put = (key, label, value, extra = {}) => {
    if (value !== null && value !== undefined && value !== '') fields[key] = { label, value: String(value), ...(sample ? { note: sample } : {}), ...extra };
  };
  put('latestNav', 'Latest NAV per unit', money(f.latestNav), { asOf: f.latestNavDate });
  put('navAtCost', 'Latest NAV per unit at cost', money(f.latestNavAtCost), { asOf: f.latestNavDate });
  put('category', 'Category', f.category);
  put('fundType', 'Structure', f.fundType === 'CLOSED_END' ? 'Closed-end (units trade on the stock exchange)' : f.fundType === 'OPEN_END' ? 'Open-end' : f.fundType);
  put('amc', 'Asset manager', f.amcName);
  put('inception', 'Launch date', f.inceptionDate);
  put('expenseRatio', 'Expense ratio', f.expenseRatioPct === null || f.expenseRatioPct === undefined ? null : `${Number(f.expenseRatioPct)}% a year`);
  put('riskLevel', 'Risk level (as stated by FundBridge data)', f.riskLevel);
  put('benchmark', 'Benchmark', f.benchmarkName);
  put('minInvestment', 'Minimum investment', money(f.minInvestmentBdt));
  put('netAssets', 'Net assets', money(f.aumBdt), { asOf: f.aumAsOf });
  put('objective', 'Objective', f.objective);
  if (dividends.length) {
    put('dividends', 'Dividends', dividends.slice(0, 5).map((d) => `${d.financialYear}: ${d.ratePct}%`).join('; '));
  }
  const si = perf && perf.periods ? perf.periods.find((p) => p.key === 'SI') : null;
  if (si && si.returnPct !== null && si.returnPct !== undefined) {
    put('returnSinceStart', 'Price return since the first NAV on FundBridge', `${si.returnPct}% (from ${perf.firstNavDate} to ${perf.asOf}, NAV price change only, dividends not included)`, { asOf: perf.asOf });
  }
  return {
    label: f.name,
    fundData: { name: f.name, asOf: f.latestNavDate, provenance: f.dataProvenance, fields },
    docKeys: await indexer.searchableKeys({ fundId }),
  };
}

async function campaignMaterial(campaignId, user) {
  const c = await campaigns.getCampaign(campaignId, user); // 404 if the user may not see it
  return { label: c.title, docKeys: await indexer.searchableKeys({ campaignId }) };
}

async function portfolioMaterial(user) {
  if (!hasRole(user, 'INVESTOR')) throw new AppError(403, 'INVESTOR_ONLY', 'Only investor accounts have a portfolio to explain.');
  const s = await portfolio.summary(user);
  const f = s.funds;
  // Percentages and counts only: no fund names, ids or amounts leave the backend (brief 10.2).
  return {
    label: 'Your portfolio',
    portfolio: {
      asOf: s.asOf,
      fundCount: f.holdings.length,
      largestFundPct: f.holdings.length ? Math.max(...f.holdings.map((h) => h.weightPct || 0)) : null,
      allocation: f.allocationByCategory.map((a) => ({ category: a.category, pct: a.pct })),
      campaignCount: s.crowdfunding.totals.campaigns,
    },
    docKeys: [],
  };
}

async function material(scopeType, scopeId, user) {
  if (scopeType === 'FUND') return fundMaterial(scopeId, user);
  if (scopeType === 'CAMPAIGN') return campaignMaterial(scopeId, user);
  if (scopeType === 'PORTFOLIO') return portfolioMaterial(user);
  return { label: 'FundBridge', docKeys: await indexer.searchableKeys() };
}

// ---------- conversations ----------

async function ownConversation(db, id, user) {
  const [[c]] = await db.query('SELECT * FROM aiConversations WHERE id = ? AND userId = ?', [id, user.id]);
  if (!c) throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
  return c;
}

const toMessage = (m) => ({
  id: Number(m.id),
  role: m.role,
  content: m.content,
  language: m.language || null,
  answer: m.answer ? (typeof m.answer === 'string' ? JSON.parse(m.answer) : m.answer) : null,
  dataProvenance: m.dataProvenance,
  createdAt: toIso(m.createdAt),
});

const toConversation = (c) => ({ id: c.id, title: c.title, scopeType: c.scopeType, scopeId: c.scopeId, createdAt: toIso(c.createdAt), updatedAt: toIso(c.updatedAt) });

async function chat(user, { message, conversationId, scope }) {
  let conv = conversationId ? await ownConversation(pool, conversationId, user) : null;
  const scopeType = conv ? conv.scopeType : scope ? scope.type : 'GENERAL';
  const scopeId = conv ? conv.scopeId : scope ? scope.id || null : null;
  const m = await material(scopeType, scopeId, user);

  let history = [];
  if (conv) {
    const [rows] = await pool.query('SELECT role, content, answer FROM aiMessages WHERE conversationId = ? ORDER BY id DESC LIMIT ?', [conv.id, HISTORY_TURNS]);
    history = rows.reverse().map((r) => {
      const a = r.answer ? (typeof r.answer === 'string' ? JSON.parse(r.answer) : r.answer) : null;
      return { role: r.role === 'USER' ? 'user' : 'assistant', text: (a ? a.shortAnswer || a.text : r.content).slice(0, 1500) };
    });
  }

  const res = await ai.call('POST', '/v1/answer', {
    json: { question: message, allowed_doc_keys: m.docKeys, fund_data: m.fundData || null, portfolio: m.portfolio || null, history },
  });
  const { answer, meta } = res.data;

  const saved = await withTransaction(async (conn) => {
    if (!conv) {
      const [r] = await conn.query('INSERT INTO aiConversations (userId, scopeType, scopeId, title) VALUES (?, ?, ?, ?)', [
        user.id,
        scopeType,
        scopeId,
        message.replace(/\s+/g, ' ').slice(0, 140),
      ]);
      conv = { id: r.insertId };
    }
    await conn.query('INSERT INTO aiMessages (conversationId, role, content, language, dataProvenance) VALUES (?, ?, ?, ?, ?)', [conv.id, 'USER', message, answer.language, 'USER']);
    const [r2] = await conn.query(
      `INSERT INTO aiMessages (conversationId, role, content, language, answer, provider, model, promptVersion, chunkIds, latencyMs, tokensIn, tokensOut, declined, abstained, dataProvenance)
       VALUES (?, 'ASSISTANT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AI_GENERATED')`,
      [
        conv.id,
        answer.text,
        answer.language,
        JSON.stringify(answer),
        meta.provider,
        meta.model,
        meta.prompt_version,
        JSON.stringify(meta.chunk_ids || []),
        meta.latency_ms ?? null,
        meta.tokens_in ?? null,
        meta.tokens_out ?? null,
        answer.declined ? 1 : 0,
        answer.abstained ? 1 : 0,
      ],
    );
    await conn.query('UPDATE aiConversations SET updatedAt = CURRENT_TIMESTAMP WHERE id = ?', [conv.id]);
    return r2.insertId;
  });
  const [[row]] = await pool.query('SELECT * FROM aiMessages WHERE id = ?', [saved]);
  return {
    conversationId: conv.id,
    scope: { type: scopeType, id: scopeId, label: m.label },
    message: toMessage(row),
    meta: { provider: meta.provider, model: meta.model, path: meta.path, declined: meta.declined, abstained: meta.abstained, fallback: Boolean(meta.fallback) },
  };
}

async function listConversations(user) {
  const [rows] = await pool.query('SELECT * FROM aiConversations WHERE userId = ? ORDER BY updatedAt DESC, id DESC LIMIT 50', [user.id]);
  return rows.map(toConversation);
}

async function getConversation(user, id) {
  const c = await ownConversation(pool, id, user);
  const [rows] = await pool.query('SELECT * FROM aiMessages WHERE conversationId = ? ORDER BY id', [id]);
  let label = null;
  if (c.scopeType === 'FUND') label = (await funds.getFundDetail(c.scopeId, user).catch(() => null))?.name || null;
  if (c.scopeType === 'CAMPAIGN') label = (await campaigns.getCampaign(c.scopeId, user).catch(() => null))?.title || null;
  return { ...toConversation(c), scopeLabel: label, messages: rows.map(toMessage) };
}

async function deleteConversation(user, id) {
  await ownConversation(pool, id, user);
  await pool.query('DELETE FROM aiConversations WHERE id = ? AND userId = ?', [id, user.id]);
  return { deletedId: id };
}

// ---------- status ----------

async function status(user) {
  const h = await ai.health();
  return {
    available: h.available,
    mode: h.available ? (h.provider === 'none' ? 'DOCUMENTS_ONLY' : 'LANGUAGE_MODEL') : null,
    documents: h.available ? h.documents : null,
    canExplainPortfolio: hasRole(user, 'INVESTOR'),
  };
}

async function adminStatus() {
  const h = await ai.health();
  const [docs] = await pool.query(
    `SELECT i.*, COALESCE(f.name, k.title) AS ownerLabel, COALESCE(fd.fundId, cd.campaignId) AS ownerId
       FROM aiDocumentIndex i
       LEFT JOIN fundDocuments fd ON i.sourceType = 'FUND_DOC' AND fd.id = i.sourceId
       LEFT JOIN funds f ON f.id = fd.fundId
       LEFT JOIN campaignDocuments cd ON i.sourceType = 'CAMPAIGN_DOC' AND cd.id = i.sourceId
       LEFT JOIN campaigns k ON k.id = cd.campaignId
      ORDER BY i.sourceType, i.sourceId`,
  );
  const wanted = await indexer.allowedDocuments();
  const [[stats]] = await pool.query(
    `SELECT COUNT(*) AS answers, COALESCE(SUM(declined), 0) AS declined, COALESCE(SUM(abstained), 0) AS abstained, AVG(latencyMs) AS avgLatency
       FROM aiMessages WHERE role = 'ASSISTANT' AND createdAt >= UTC_TIMESTAMP() - INTERVAL 7 DAY`,
  );
  const [byModel] = await pool.query(
    `SELECT provider, model, promptVersion, COUNT(*) AS answers FROM aiMessages
      WHERE role = 'ASSISTANT' AND createdAt >= UTC_TIMESTAMP() - INTERVAL 7 DAY GROUP BY provider, model, promptVersion ORDER BY answers DESC`,
  );
  const indexed = new Set(docs.filter((d) => d.status === 'INDEXED').map((d) => d.docKey));
  return {
    service: h,
    breaker: ai.breakerState(),
    documents: docs.map(({ sha256, ...d }) => ({ ...d, ownerId: d.ownerId === null ? null : Number(d.ownerId), indexedAt: toIso(d.indexedAt) })),
    waiting: wanted
      .filter((d) => !docs.some((x) => x.docKey === d.docKey))
      .map((d) => ({ docKey: d.docKey, sourceType: d.sourceType, title: d.title, ownerLabel: d.ownerLabel, ownerId: d.ownerId })),
    indexedCount: indexed.size,
    // Counts only: what people asked is not shown here.
    last7Days: {
      answers: Number(stats.answers),
      declined: Number(stats.declined),
      abstained: Number(stats.abstained),
      averageLatencyMs: stats.avgLatency === null ? null : Math.round(Number(stats.avgLatency)),
      byModel: byModel.map((r) => ({ ...r, answers: Number(r.answers) })),
    },
  };
}

module.exports = { chat, listConversations, getConversation, deleteConversation, status, adminStatus, sync: indexer.sync };
