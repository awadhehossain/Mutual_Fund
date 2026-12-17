const { z } = require('zod');

const FUND_TYPES = ['OPEN_END', 'CLOSED_END'];
const RISK_LEVELS = ['LOW', 'MODERATE', 'HIGH'];
const STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'];
const PROVENANCE = ['SAMPLE', 'SOURCED'];
const DOC_TYPES = ['FACT_SHEET', 'PROSPECTUS', 'ANNUAL_REPORT', 'QUARTERLY_REPORT', 'OTHER'];
const NAV_RANGES = ['1M', '3M', '6M', '1Y', '3Y', '5Y', 'ALL'];

// ---------- building blocks ----------

const emptyToUndefined = (v) => (v === '' || v === null ? undefined : v);
const emptyToNull = (v) => (v === '' || v === undefined ? null : v);

function isRealDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const dateString = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD')
  .refine(isRealDate, 'This is not a real calendar date');

/** A decimal kept as a string so no precision is lost on the way to MySQL. */
function decimal(maxDp, { positive = false, maxIntDigits = 15 } = {}) {
  const pattern = new RegExp(`^\\d{1,${maxIntDigits}}(\\.\\d{1,${maxDp}})?$`);
  return z
    .union([z.string(), z.number()])
    .transform((v) => (typeof v === 'number' ? String(v) : v.trim()))
    .refine((v) => pattern.test(v), `Must be a non-negative number with at most ${maxDp} decimal places`)
    .refine((v) => !positive || Number(v) > 0, 'Must be greater than 0');
}

const optionalDecimal = (maxDp, opts) => z.preprocess(emptyToNull, decimal(maxDp, opts).nullable());
const optionalDate = z.preprocess(emptyToNull, dateString.nullable());
const optionalText = (max) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable());
const upper = (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v);

/** Accepts ?x=a&x=b (array) or ?x=a, returns an array or undefined. */
const multiValue = z.preprocess(
  (v) => {
    if (v === undefined || v === '') return undefined;
    return (Array.isArray(v) ? v : [v]).filter((x) => x !== '');
  },
  z.array(z.string().trim().min(1).max(150)).max(20).optional(),
);

const optionalNumber = z.preprocess(emptyToUndefined, z.coerce.number().optional());

// ---------- params ----------

const positiveId = z.coerce
  .number({ error: 'Must be a positive whole number' })
  .int('Must be a positive whole number')
  .positive('Must be a positive whole number');
const idParam = z.object({ id: positiveId });
const navParams = z.object({ id: positiveId, navId: positiveId });
const docParams = z.object({ id: positiveId, docId: positiveId });

// ---------- queries ----------

const listQuery = z.object({
  search: z.preprocess(
    emptyToUndefined,
    z.string().trim().transform((s) => s.slice(0, 100)).optional(),
  ),
  category: multiValue,
  amc: multiValue,
  fundType: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(FUND_TYPES).optional()),
  riskLevel: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(RISK_LEVELS).optional()),
  minReturn1Y: optionalNumber,
  maxReturn1Y: optionalNumber,
  maxExpenseRatio: optionalNumber,
  sort: z.preprocess(emptyToUndefined, z.string().trim().optional()), // checked against a whitelist in the service
  order: z.preprocess((v) => (typeof v === 'string' ? v.toLowerCase() : emptyToUndefined(v)), z.enum(['asc', 'desc']).default('asc')),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(1)),
  limit: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(50, 'limit can be at most 50').default(12)),
});

const navHistoryQuery = z
  .object({
    range: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(NAV_RANGES).optional()),
    from: z.preprocess(emptyToUndefined, dateString.optional()),
    to: z.preprocess(emptyToUndefined, dateString.optional()),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '"from" must be on or before "to"', path: ['from'] });

const compareQuery = z.object({
  ids: z.preprocess(
    (v) => {
      if (v === undefined || v === '') return [];
      const parts = (Array.isArray(v) ? v : [v]).flatMap((x) => String(x).split(','));
      return parts.map((x) => x.trim()).filter(Boolean);
    },
    z
      .array(positiveId)
      .min(2, 'Choose at least 2 funds to compare')
      .max(4, 'You can compare up to 4 funds')
      .refine((ids) => new Set(ids).size === ids.length, 'Each fund can appear only once'),
  ),
});

const navWriteQuery = z.object({
  mode: z.preprocess((v) => (typeof v === 'string' ? v.toLowerCase() : emptyToUndefined(v)), z.enum(['insert', 'upsert']).default('insert')),
});

// ---------- bodies ----------

const fundBody = z
  .object({
    name: z.string().trim().min(2).max(150),
    tradingCode: z.preprocess((v) => upper(emptyToNull(v)), z.string().regex(/^[A-Z0-9]{2,20}$/, 'Use 2-20 letters or digits, as on DSE').nullable()),
    amcName: z.string().trim().min(2).max(150),
    category: z.string().trim().min(2).max(50),
    fundType: z.preprocess(upper, z.enum(FUND_TYPES)),
    riskLevel: z.preprocess((v) => upper(emptyToNull(v)), z.enum(RISK_LEVELS).nullable()),
    inceptionDate: optionalDate,
    currency: z.preprocess((v) => upper(emptyToUndefined(v)), z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code').default('BDT')),
    faceValue: optionalDecimal(4, { positive: true }),
    aumBdt: optionalDecimal(2),
    aumAsOf: optionalDate,
    expenseRatioPct: optionalDecimal(4, { maxIntDigits: 3 }).refine((v) => v === null || Number(v) <= 100, 'Must be at most 100'),
    minInvestmentBdt: optionalDecimal(2),
    benchmarkName: optionalText(150),
    objective: optionalText(5000),
    description: optionalText(5000),
    riskDisclosure: optionalText(5000),
    dataProvenance: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(PROVENANCE).default('SAMPLE')),
    sourceNote: optionalText(255),
  })
  .superRefine((f, ctx) => {
    if (f.aumBdt !== null && !f.aumAsOf) {
      ctx.addIssue({ code: 'custom', path: ['aumAsOf'], message: 'aumAsOf is required when aumBdt is set' });
    }
    if (f.dataProvenance === 'SOURCED' && !f.sourceNote) {
      ctx.addIssue({ code: 'custom', path: ['sourceNote'], message: 'sourceNote is required for SOURCED data' });
    }
  });

const statusBody = z.object({
  status: z.preprocess(upper, z.enum(STATUSES)),
});

const navEntry = z.object({
  navDate: dateString,
  navValue: decimal(4, { positive: true }),
  navAtCost: z.preprocess(emptyToNull, decimal(4, { positive: true }).nullable()),
  source: optionalText(255),
  dataProvenance: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(PROVENANCE).default('SAMPLE')),
});

// Accepts one NAV object or an array of up to 1000.
const navCreateBody = z.preprocess(
  (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : v),
  z.array(navEntry).min(1, 'Send at least one NAV row').max(1000, 'Send at most 1000 NAV rows per request'),
);

const navUpdateBody = z.object({
  navValue: decimal(4, { positive: true }),
  navAtCost: z.preprocess(emptyToNull, decimal(4, { positive: true }).nullable()).optional(),
  source: optionalText(255).optional(),
});

// ---------- Part 2: management, review, dividends, AMCs ----------

const SUBMISSION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

const manageListQuery = z.object({
  status: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(STATUSES).optional()),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
});

const submissionQuery = z.object({
  status: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(SUBMISSION_STATUSES).optional()),
});

const reviewIds = z
  .array(positiveId)
  .min(1, 'Choose at least one NAV submission')
  .max(500, 'Review at most 500 at a time')
  .refine((ids) => new Set(ids).size === ids.length, 'Each submission can appear only once');

const approveBody = z.object({ ids: reviewIds, note: optionalText(500).optional() });
const reviewNote = z.string().trim().min(3, 'Write a short reason (at least 3 characters)').max(500);
const rejectBody = z.object({ ids: reviewIds, note: reviewNote });
const returnBody = z.object({ note: reviewNote });

const financialYear = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}$/, 'Use the format 2025-26')
  .refine((v) => (Number(v.slice(0, 4)) + 1) % 100 === Number(v.slice(5)), 'The second year must follow the first, like 2025-26');

const dividendBody = z.object({
  financialYear,
  ratePct: decimal(2, { maxIntDigits: 4 }).refine((v) => Number(v) <= 1000, 'At most 1000%'),
  kind: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(['CASH', 'REINVESTMENT', 'NOT_STATED']).default('NOT_STATED')),
  recordDate: optionalDate.optional().default(null),
  note: optionalText(255).optional().default(null),
  source: optionalText(255).optional().default(null),
  sourceUrl: z.preprocess(emptyToNull, z.string().trim().url('Enter a full link starting with https://').max(500).nullable()).optional().default(null),
});

const dividendParams = z.object({ id: positiveId, dividendId: positiveId });
const amcParam = z.object({ name: z.string().trim().min(2).max(150) });

const documentBody = z.object({
  title: z.string().trim().min(2).max(200),
  docType: z.preprocess(upper, z.enum(DOC_TYPES)),
  publishedDate: optionalDate.optional(),
  dataProvenance: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(PROVENANCE).default('SAMPLE')),
});

module.exports = {
  FUND_TYPES,
  RISK_LEVELS,
  STATUSES,
  PROVENANCE,
  DOC_TYPES,
  NAV_RANGES,
  idParam,
  navParams,
  docParams,
  listQuery,
  navHistoryQuery,
  compareQuery,
  navWriteQuery,
  fundBody,
  statusBody,
  navCreateBody,
  navUpdateBody,
  documentBody,
  positiveId,
  manageListQuery,
  submissionQuery,
  approveBody,
  rejectBody,
  returnBody,
  dividendBody,
  dividendParams,
  amcParam,
};
