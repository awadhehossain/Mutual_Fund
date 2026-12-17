/**
 * Keeps the AI service's index in step with the PDFs that may be shown to the public:
 * documents of published funds, and of campaigns an administrator has approved (and that are still
 * visible). New or changed files are sent; files that are no longer allowed are removed.
 * Runs on a schedule; if the AI service is down it simply stops and tries again next time.
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const env = require('../../config/env');
const { pool } = require('../../config/db');
const { isPubliclyVisible } = require('../crowdfunding/campaignStateMachine');
const ai = require('./aiClient');

const CAMPAIGN_DIR = path.join(path.dirname(env.uploadDir), 'campaign-documents');

async function allowedDocuments(db = pool) {
  const [funds] = await db.query(
    `SELECT d.id, d.title, d.docType, d.publishedDate, d.storedFileName, f.name AS ownerLabel, d.fundId AS ownerId
       FROM fundDocuments d JOIN funds f ON f.id = d.fundId WHERE f.status = 'PUBLISHED'`,
  );
  const [campaigns] = await db.query(
    `SELECT d.id, d.title, d.docType, DATE(d.createdAt) AS publishedDate, d.storedFileName, k.title AS ownerLabel, d.campaignId AS ownerId, k.status, k.openedAt
       FROM campaignDocuments d JOIN campaigns k ON k.id = d.campaignId`,
  );
  return [
    ...funds.map((d) => ({ ...d, docKey: `fund-doc:${d.id}`, sourceType: 'FUND_DOC', file: path.join(env.uploadDir, d.storedFileName) })),
    ...campaigns
      .filter((k) => isPubliclyVisible(k))
      .map((d) => ({ ...d, docKey: `campaign-doc:${d.id}`, sourceType: 'CAMPAIGN_DOC', file: path.join(CAMPAIGN_DIR, d.storedFileName) })),
  ];
}

async function sync() {
  const result = { indexed: 0, unchanged: 0, removed: 0, failed: 0, missingFiles: 0, error: null };
  const wanted = await allowedDocuments();
  const [rows] = await pool.query('SELECT * FROM aiDocumentIndex');
  const known = new Map(rows.map((r) => [r.docKey, r]));
  try {
    // What the AI service really holds (its data folder may have been wiped or reused).
    const held = new Map((await ai.call('GET', '/v1/documents')).data.map((d) => [d.doc_key, d.sha256]));
    for (const d of wanted) {
      let data;
      try {
        data = await fs.readFile(d.file);
      } catch {
        result.missingFiles += 1;
        continue;
      }
      const sha = crypto.createHash('sha256').update(data).digest('hex');
      const k = known.get(d.docKey);
      if (k && k.sha256 === sha && ((k.status === 'INDEXED' && held.get(d.docKey) === sha) || k.status === 'FAILED')) {
        result.unchanged += 1;
        continue;
      }
      const form = new FormData();
      form.append('doc_key', d.docKey);
      form.append('title', d.title);
      form.append('doc_type', d.docType);
      if (d.publishedDate) form.append('published_date', String(d.publishedDate).slice(0, 10));
      if (d.ownerLabel) form.append('owner_label', d.ownerLabel.slice(0, 200));
      form.append('file', new Blob([data], { type: 'application/pdf' }), `${d.docKey.replace(':', '-')}.pdf`);
      try {
        const r = await ai.call('POST', '/v1/documents', { form, timeoutMs: 60_000 });
        await pool.query(
          `REPLACE INTO aiDocumentIndex (docKey, sourceType, sourceId, title, sha256, status, pages, chunks, injectionFlags, error, indexedAt)
           VALUES (?, ?, ?, ?, ?, 'INDEXED', ?, ?, ?, NULL, CURRENT_TIMESTAMP)`,
          [d.docKey, d.sourceType, d.id, d.title, sha, r.data.pages, r.data.chunks, r.data.injection_flags],
        );
        result.indexed += 1;
      } catch (err) {
        if (err.code === 'AI_UNAVAILABLE') throw err;
        // An unreadable PDF (e.g. a scan with no text): remember it so it isn't sent again until it changes.
        await pool.query(
          `REPLACE INTO aiDocumentIndex (docKey, sourceType, sourceId, title, sha256, status, error, indexedAt)
           VALUES (?, ?, ?, ?, ?, 'FAILED', ?, CURRENT_TIMESTAMP)`,
          [d.docKey, d.sourceType, d.id, d.title, sha, String(err.message).slice(0, 300)],
        );
        result.failed += 1;
      }
    }
    const wantedKeys = new Set(wanted.map((d) => d.docKey));
    for (const key of new Set([...rows.map((r) => r.docKey), ...held.keys()])) {
      if (wantedKeys.has(key)) continue;
      if (held.has(key)) await ai.call('DELETE', `/v1/documents/${encodeURIComponent(key)}`);
      await pool.query('DELETE FROM aiDocumentIndex WHERE docKey = ?', [key]);
      result.removed += 1;
    }
  } catch (err) {
    if (err.code !== 'AI_UNAVAILABLE') throw err;
    result.error = 'AI_UNAVAILABLE';
  }
  return result;
}

/** Document keys a request may search: indexed and still allowed. */
async function searchableKeys({ fundId = null, campaignId = null } = {}) {
  const wanted = await allowedDocuments();
  const [rows] = await pool.query("SELECT docKey FROM aiDocumentIndex WHERE status = 'INDEXED'");
  const indexed = new Set(rows.map((r) => r.docKey));
  const [fundDocs] = fundId ? await pool.query('SELECT id FROM fundDocuments WHERE fundId = ?', [fundId]) : [[]];
  const [campDocs] = campaignId ? await pool.query('SELECT id FROM campaignDocuments WHERE campaignId = ?', [campaignId]) : [[]];
  const scope = fundId ? new Set(fundDocs.map((d) => `fund-doc:${d.id}`)) : campaignId ? new Set(campDocs.map((d) => `campaign-doc:${d.id}`)) : null;
  return wanted.map((d) => d.docKey).filter((k) => indexed.has(k) && (!scope || scope.has(k)));
}

module.exports = { sync, searchableKeys, allowedDocuments };
