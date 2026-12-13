const express = require('express');
const validate = require('../../middleware/validate');
const requireRole = require('../../middleware/requireRole');
const { ok } = require('../../utils/http');
const v = require('./admin.validators');
const service = require('./admin.service');

// Everything under /api/admin needs the ADMIN role. Each change is written to the audit log.
const router = express.Router();
router.use(requireRole('ADMIN'));

router.get('/overview', async (_req, res) => ok(res, await service.overview()));

router.get('/users', validate({ query: v.userListQuery }), async (req, res) => {
  const { data, meta } = await service.listUsers(req.valid.query);
  ok(res, data, meta);
});
router.get('/users/:id', validate({ params: v.idParam }), async (req, res) => ok(res, await service.getUser(req.valid.params.id)));
router.put('/users/:id/roles', validate({ params: v.idParam, body: v.rolesBody }), async (req, res) =>
  ok(res, await service.setRoles(req.valid.params.id, req.valid.body, req.user, req.ip)),
);
router.patch('/users/:id/status', validate({ params: v.idParam, body: v.statusBody }), async (req, res) =>
  ok(res, await service.setStatus(req.valid.params.id, req.valid.body.status, req.user, req.ip)),
);
router.post('/users/:id/unlock', validate({ params: v.idParam }), async (req, res) =>
  ok(res, await service.unlockUser(req.valid.params.id, req.user, req.ip)),
);

router.get('/audit-logs', validate({ query: v.auditQuery }), async (req, res) => {
  const { data, meta } = await service.listAudit(req.valid.query);
  ok(res, data, meta);
});
router.get('/audit-logs/export', validate({ query: v.auditQuery }), async (req, res) => {
  const { csv } = await service.exportAuditCsv(req.valid.query, req.user, req.ip);
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="fundbridge-audit-log-${stamp}.csv"`);
  res.send(csv);
});

module.exports = router;
