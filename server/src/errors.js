// One error class for every expected failure. The error handler turns it into
// { "error": { "message": "...", "field": "..." } } with its status (D26).
export class AppError extends Error {
  /**
   * @param {number} status HTTP status code
   * @param {string} message safe to show to the user
   * @param {string} [field] the request field that caused it, if any
   */
  constructor(status, message, field) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.field = field;
  }
}

export const badRequest = (message, field) => new AppError(400, message, field);
export const notFound = (message, field) => new AppError(404, message, field);
export const conflict = (message, field) => new AppError(409, message, field);
