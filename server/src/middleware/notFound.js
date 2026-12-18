import { notFound as notFoundError } from '../errors.js';

// Any request no route answered (AC-51).
export function notFound(req, res, next) {
  next(notFoundError(`Route not found: ${req.method} ${req.path}`));
}
