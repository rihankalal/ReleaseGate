import express from 'express';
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
 */
export function createApp({ fingerprintKey } = {}) {
  if (typeof fingerprintKey !== 'string' || fingerprintKey.trim() === '') {
    throw new Error('createApp needs a fingerprintKey (FINGERPRINT_KEY from the server settings).');
  }
  const app = express();
  app.locals.fingerprintKey = fingerprintKey;
  app.use(requestLog());
  app.use(express.json({ limit: MAX_REQUEST_BODY }));
  app.use('/api/health', healthRouter);
  app.use('/api', requireDb());
  app.use('/api/projects', projectsRouter);
  app.use('/api/checks', checksRouter);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
