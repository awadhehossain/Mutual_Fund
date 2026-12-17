const { z } = require('zod');
const { positiveId } = require('../funds/fund.validators');
const { STATUSES, DISCOVERY_STATUSES } = require('./campaignStateMachine');

const CATEGORIES = ['SME', 'AGRICULTURE', 'RENEWABLE_ENERGY', 'INFRASTRUCTURE'];
const DOC_TYPES = ['PROPOSAL', 'FINANCIALS', 'LICENSE', 'OTHER'];

const emptyToUndefined = (v) => (v === '' || v === null ? undefined : v);
const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
const upper = (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v);

function isRealDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
const dateString = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD').refine(isRealDate, 'This is not a real calendar date');

/** Taka amount kept as a string (2 decimal places at most). */
const taka = ({ min, max }) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => (typeof v === 'number' ? String(v) : v.trim().replace(/,/g, '')))
    .refine((v) => /^\d{1,13}(\.\d{1,2})?$/.test(v), 'Enter an amount in taka, with at most 2 decimal places')
    .refine((v) => Number(v) >= min, `Must be at least Tk ${min.toLocaleString('en-IN')}`)
    .refine((v) => Number(v) <= max, `Must be at most Tk ${max.toLocaleString('en-IN')}`);

const optText = (min, max) => z.preprocess(emptyToNull, z.string().trim().min(min, `Write at least ${min} characters`).max(max, `Keep it under ${max} characters`).nullable());

const page = z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(1));
const limit = (d) => z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(50).default(d));
const search = z.preprocess(emptyToUndefined, z.string().trim().transform((s) => s.slice(0, 100)).optional());

const idParam = z.object({ id: positiveId });
const docParams = z.object({ id: positiveId, docId: positiveId });

const publicListQuery = z.object({
  search,
  category: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(CATEGORIES).optional()),
  status: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(DISCOVERY_STATUSES).optional()),
  sort: z.preprocess(emptyToUndefined, z.enum(['closing', 'newest', 'progress']).default('closing')),
  page,
  limit: limit(12),
});

const adminListQuery = z.object({
  search,
  status: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(STATUSES).optional()),
  page,
  limit: limit(20),
});

const mineQuery = z.object({ page, limit: limit(50) });

const fields = {
  title: z.string().trim().min(5, 'Write at least 5 characters').max(150, 'Keep it under 150 characters'),
  categoryCode: z.preprocess((v) => upper(emptyToNull(v)), z.enum(CATEGORIES).nullable()),
  summary: optText(20, 300),
  description: optText(50, 10000),
  useOfFunds: optText(20, 5000),
  returnModel: optText(10, 3000),
  riskDisclosure: optText(30, 5000),
  district: optText(2, 60),
  targetAmountBdt: z.preprocess(emptyToNull, taka({ min: 10000, max: 1000000000 }).nullable()),
  startDate: z.preprocess(emptyToNull, dateString.nullable()),
  endDate: z.preprocess(emptyToNull, dateString.nullable()),
};

const campaignCreateBody = z.object(fields).partial().required({ title: true }).strict();
const campaignUpdateBody = z
  .object(fields)
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Send at least one field to change');

const transitionBody = z.object({
  to: z.preprocess(upper, z.enum(STATUSES, { error: 'Unknown campaign status' })),
  comment: z.preprocess(emptyToUndefined, z.string().trim().max(1000).optional()),
});

const documentBody = z.object({
  title: z.string().trim().min(3).max(200),
  docType: z.preprocess(upper, z.enum(DOC_TYPES)),
});

const updateBody = z.object({
  title: z.string().trim().min(3).max(150),
  body: z.string().trim().min(10, 'Write at least 10 characters').max(5000),
});

const milestoneBody = z.object({ note: z.string().trim().min(10, 'Describe what was delivered (at least 10 characters)').max(1000) });

const contributionBody = z.object({ amountBdt: taka({ min: 1, max: 1000000000 }) });

// Sent by the client so a double click or a retry never creates two contributions.
const idempotencyKey = z.string().trim().regex(/^[A-Za-z0-9_-]{8,64}$/, 'Idempotency-Key must be 8-64 letters, digits, "-" or "_"');

const organizerProfileBody = z.object({
  organizationName: z.string().trim().min(2).max(150),
  about: optText(0, 2000),
  website: z.preprocess(emptyToNull, z.string().trim().url('Enter a full address starting with https://').max(255).refine((u) => /^https?:\/\//i.test(u), 'Use an http(s) address').nullable()),
  district: optText(2, 60),
});

const settingsBody = z
  .object({
    minContributionBdt: z.number().int().min(1).max(10000000),
    maxContributionBdt: z.number().int().min(1).max(100000000),
    perInvestorCapBdt: z.number().int().min(1).max(1000000000).nullable(),
    allowOverfunding: z.boolean(),
    maxCampaignDays: z.number().int().min(7).max(365),
  })
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Send at least one setting to change');

module.exports = {
  CATEGORIES,
  idParam,
  docParams,
  publicListQuery,
  adminListQuery,
  mineQuery,
  campaignCreateBody,
  campaignUpdateBody,
  transitionBody,
  documentBody,
  updateBody,
  milestoneBody,
  contributionBody,
  idempotencyKey,
  organizerProfileBody,
  settingsBody,
};
