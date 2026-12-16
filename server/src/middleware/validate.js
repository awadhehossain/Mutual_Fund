const AppError = require('../utils/AppError');

/**
 * Validates req.params / req.query / req.body with zod schemas.
 * Parsed values go to req.valid.{params,query,body}. (Express 5 makes req.query read-only,
 * so we don't overwrite it.)
 */
function validate(schemas) {
  return (req, _res, next) => {
    req.valid = req.valid || {};
    const fields = [];
    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (result.success) {
        req.valid[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          fields.push({ field: issue.path.join('.') || part, message: issue.message });
        }
      }
    }
    if (fields.length) return next(new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', fields));
    return next();
  };
}

module.exports = validate;
