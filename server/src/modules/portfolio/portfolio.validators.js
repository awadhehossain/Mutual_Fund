const { z } = require('zod');
const { positiveId } = require('../funds/fund.validators');

const emptyToUndefined = (v) => (v === '' || v === null ? undefined : v);
const upper = (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v);

const money = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === 'number' ? String(v) : v.trim().replace(/,/g, '')))
  .refine((v) => /^\d{1,13}(\.\d{1,2})?$/.test(v), 'Enter an amount in taka, with at most 2 decimal places')
  .refine((v) => Number(v) > 0, 'Must be more than zero');

const units = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === 'number' ? String(v) : v.trim()))
  .refine((v) => /^\d{1,15}(\.\d{1,6})?$/.test(v), 'Enter units with at most 6 decimal places')
  .refine((v) => /[1-9]/.test(v), 'Must be more than zero');

const investmentBody = z.object({ fundId: positiveId, amountBdt: money }).strict();
const withdrawalBody = z.object({ fundId: positiveId, units }).strict();

// The brief asks for a UUID in the Idempotency-Key header of every POST …/simulate.
const uuidKey = z
  .string()
  .trim()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i, 'Idempotency-Key must be a UUID')
  .transform((s) => s.toLowerCase());

const idParam = z.object({ id: positiveId });
const kindParam = z.object({ kind: z.preprocess(upper, z.enum(['INVESTMENT', 'WITHDRAWAL'])), id: positiveId });

const requestListQuery = z.object({
  status: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'CANCELLED']).optional()),
  kind: z.preprocess((v) => upper(emptyToUndefined(v)), z.enum(['INVESTMENT', 'WITHDRAWAL']).optional()),
});

const reviewBody = z.object({ note: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()) });
const rejectBody = z.object({ note: z.string().trim().min(3, 'Write a short reason; the investor will see it.').max(500) });
const reportQuery = z.object({ format: z.preprocess((v) => (typeof v === 'string' ? v.toLowerCase() : v), z.enum(['csv', 'pdf']).default('pdf')) });

module.exports = { investmentBody, withdrawalBody, uuidKey, idParam, kindParam, requestListQuery, reviewBody, rejectBody, reportQuery };
