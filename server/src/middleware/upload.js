const multer = require('multer');
const env = require('../config/env');

// Files are kept in memory first, so we can check their real content (magic bytes)
// before anything is written to disk.
const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 1 },
}).single('file');

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
}).single('file');

module.exports = { pdfUpload, csvUpload };
