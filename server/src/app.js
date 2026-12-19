import express from 'express';
import { apiRateLimit, REQUESTS_PER_MINUTE } from './middleware/rateLimit.js';
import { securityHeaders } from './middleware/securityHeaders.js';
import healthRouter from './routes/health.js';
import projectsRouter from './routes/projects.js';
import checksRouter from './routes/checks.js';
import { requestLog } from './middleware/requestLog.js';
import { requireDb } from './middleware/requireDb.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const MAX_REQUEST_BODY = '1mb'; // D10

/**
 * Builds the Express app without starting it, so tests can use it directly.
 * @param {{ fingerprintKey: string }} options fingerprintKey comes from loadConfig()
 *   (FINGERPRINT_KEY). It is never read from process.env inside a request.
 *   requestsPerMinute limits each address, so one caller can't flood the server.
 */
export function createApp({ fingerprintKey, requestsPerMinute = REQUESTS_PER_MINUTE } = {}) {
  if (typeof fingerprintKey !== 'string' || fingerprintKey.trim() === '') {
    throw new Error('createApp needs a fingerprintKey (FINGERPRINT_KEY from the server settings).');
  }
  const app = express();
  app.locals.fingerprintKey = fingerprintKey;
  app.disable('x-powered-by');
  app.use(requestLog());
  app.use(securityHeaders);
  app.use('/api', apiRateLimit(requestsPerMinute));
  app.use(express.json({ limit: MAX_REQUEST_BODY }));
  app.use('/api/health', healthRouter);
  app.use('/api', requireDb());
  app.use('/api/projects', projectsRouter);
  app.use('/api/checks', checksRouter);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
