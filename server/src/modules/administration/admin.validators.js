const { z } = require('zod');
const { ROLES } = require('../../shared/roles');

const emptyToUndefined = (v) => (v === '' ? undefined : v);
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD');

const idParam = z.object({ id: z.coerce.number().int('Must be a whole number').positive('Must be a positive whole number') });

const userListQuery = z.object({
  search: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  role: z.preprocess(emptyToUndefined, z.enum(ROLES).optional()),
  status: z.preprocess(emptyToUndefined, z.enum(['ACTIVE', 'DISABLED', 'LOCKED']).optional()),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const rolesBody = z.object({
  roles: z.array(z.enum(ROLES)).min(1, 'Keep at least one role').max(ROLES.length),
  amcName: z.preprocess((v) => (v === '' || v === undefined ? null : v), z.string().trim().min(2).max(150).nullable()),
});

const statusBody = z.object({ status: z.enum(['ACTIVE', 'DISABLED']) });

const auditQuery = z
  .object({
    action: z.preprocess(emptyToUndefined, z.string().trim().max(60).optional()),
    actor: z.preprocess(emptyToUndefined, z.string().trim().max(190).optional()),
    targetType: z.preprocess(emptyToUndefined, z.string().trim().max(40).optional()),
    outcome: z.preprocess(emptyToUndefined, z.enum(['SUCCESS', 'DENIED', 'FAILURE']).optional()),
    from: z.preprocess(emptyToUndefined, ymd.optional()),
    to: z.preprocess(emptyToUndefined, ymd.optional()),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '"from" must be on or before "to"', path: ['from'] });

module.exports = { idParam, userListQuery, rolesBody, statusBody, auditQuery };
