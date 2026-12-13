/**
 * An error we expect and want to show to the client in the team's error format.
 * Example: throw new AppError(404, 'FUND_NOT_FOUND', 'Fund 12 was not found');
 */
class AppError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    if (fields) this.fields = fields;
  }
}

module.exports = AppError;
