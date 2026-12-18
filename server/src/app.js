import express from 'express';
import healthRouter from './routes/health.js';
import projectsRouter from './routes/projects.js';
import { requestLog } from './middleware/requestLog.js';
import { requireDb } from './middleware/requireDb.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const MAX_REQUEST_BODY = '1mb'; // D10

// Builds the Express app without starting it, so tests can use it directly.
export function createApp() {
  const app = express();
  app.use(requestLog());
  app.use(express.json({ limit: MAX_REQUEST_BODY }));
  app.use('/api/health', healthRouter);
  app.use('/api', requireDb());
  app.use('/api/projects', projectsRouter);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
