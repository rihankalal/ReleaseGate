import { isDbConnected } from '../db.js';
import { AppError } from '../errors.js';

// Refuse API requests at once when MongoDB is down, instead of failing midway (AC-52).
export function requireDb(isConnected = isDbConnected) {
  return (req, res, next) => {
    if (!isConnected()) {
      next(new AppError(503, 'Database unavailable'));
      return;
    }
    next();
  };
}
