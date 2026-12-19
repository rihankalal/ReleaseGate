import { rateLimit } from 'express-rate-limit';
import { AppError } from '../errors.js';

export const REQUESTS_PER_MINUTE = 300;
const ONE_MINUTE_MS = 60_000;

/**
 * Refuses an address that asks too often, in the same error shape as every other refusal.
 * @param {number} limit requests allowed per address in one minute
 */
export const apiRateLimit = (limit) =>
  rateLimit({
    windowMs: ONE_MINUTE_MS,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => next(new AppError(429, 'Too many requests. Wait a minute and try again.')),
  });
