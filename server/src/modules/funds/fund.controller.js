/**
 * HTTP layer only: read validated input, call the service, send the response.
 * Express 5 forwards errors from async handlers to the error middleware automatically.
 */
const service = require('./fund.service');
const { ok } = require('../../utils/http');

const list = async (req, res) => {
  const { items, meta } = await service.listFunds(req.valid.query);
  ok(res, items, meta);
};

const filters = async (_req, res) => ok(res, await service.getFilters());

const compare = async (req, res) => ok(res, await service.compareFunds(req.valid.query.ids, req.user));

const getOne = async (req, res) => ok(res, await service.getFundDetail(req.valid.params.id, req.user));

const navHistory = async (req, res) =>
  ok(res, await service.getNavHistory(req.valid.params.id, req.valid.query, req.user));

const performance = async (req, res) => ok(res, await service.getPerformance(req.valid.params.id, req.user));

const documents = async (req, res) => ok(res, await service.listDocuments(req.valid.params.id, req.user));

const downloadDocument = async (req, res) => {
  const { filePath, doc } = await service.getDocumentFile(req.valid.params.id, req.valid.params.docId, req.user);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.download(filePath, doc.originalFileName, { headers: { 'Content-Type': 'application/pdf' } });
};

const create = async (req, res) => ok(res, await service.createFund(req.valid.body, req.user), undefined, 201);

const update = async (req, res) => ok(res, await service.updateFund(req.valid.params.id, req.valid.body, req.user));

const changeStatus = async (req, res) =>
  ok(res, await service.changeStatus(req.valid.params.id, req.valid.body.status, req.user));

const archive = async (req, res) => ok(res, await service.archiveFund(req.valid.params.id, req.user));

// 201 when the NAV is live (administrator); 202 Accepted when it waits for review (fund manager).
const addNav = async (req, res) => {
  const result = await service.addNav(req.valid.params.id, req.valid.body, req.valid.query.mode, req.user);
  ok(res, result, undefined, result.status === 'PENDING' ? 202 : 201);
};

const updateNav = async (req, res) => {
  const result = await service.updateNav(req.valid.params.id, req.valid.params.navId, req.valid.body, req.user);
  ok(res, result, undefined, result.status === 'PENDING' ? 202 : 200);
};

const deleteNav = async (req, res) =>
  ok(res, await service.deleteNav(req.valid.params.id, req.valid.params.navId, req.user));

const importNav = async (req, res) => {
  const report = await service.importNavCsv(req.valid.params.id, req.file, req.valid.query.mode, req.user);
  ok(res, report, undefined, report.status === 'PENDING' ? 202 : report.acceptedCount > 0 ? 201 : 200);
};

const uploadDocument = async (req, res) =>
  ok(res, await service.uploadDocument(req.valid.params.id, req.file, req.valid.body, req.user), undefined, 201);

const deleteDocument = async (req, res) =>
  ok(res, await service.deleteDocument(req.valid.params.id, req.valid.params.docId, req.user));

module.exports = {
  list,
  filters,
  compare,
  getOne,
  navHistory,
  performance,
  documents,
  downloadDocument,
  create,
  update,
  changeStatus,
  archive,
  addNav,
  updateNav,
  deleteNav,
  importNav,
  uploadDocument,
  deleteDocument,
};
