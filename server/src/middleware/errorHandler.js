const multer = require('multer');
const AppError = require('../utils/AppError');
const { explainDbError } = require('../utils/dbErrors');
const env = require('../config/env');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  let error = err;

  if (err instanceof multer.MulterError) {
    error = err.code === 'LIMIT_FILE_SIZE'
      ? new AppError(413, 'FILE_TOO_LARGE', `The file is larger than ${env.maxUploadMb} MB.`)
      : new AppError(400, 'UPLOAD_ERROR', `Upload problem: ${err.message}. Send the file in a field named "file".`);
  } else if (err && err.type === 'entity.parse.failed') {
    error = new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON.');
  } else if (err && err.type === 'entity.too.large') {
    error = new AppError(413, 'BODY_TOO_LARGE', 'The request body is too large.');
  } else if (err && err.code === 'ER_DUP_ENTRY') {
    error = new AppError(409, 'DUPLICATE', 'A record with the same unique value already exists.');
  }

  if (!(error instanceof AppError)) {
    // Unexpected: log details on the server, never send them to the client.
    const hint = explainDbError(err);
    // eslint-disable-next-line no-console
    console.error('[error]', req.method, req.originalUrl, err);
    if (hint) console.error('[hint]', hint); // eslint-disable-line no-console
    error = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong on the server.');
  }

  const body = { success: false, error: { code: error.code, message: error.message } };
  if (error.fields) body.error.fields = error.fields;
  if (req.id) body.error.traceId = req.id;
  res.status(error.status).json(body);
}

function notFound(req, _res, next) {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `No route for ${req.method} ${req.originalUrl}`));
}

module.exports = { errorHandler, notFound };
