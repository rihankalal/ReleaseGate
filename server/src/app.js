import express from 'express';
import healthRouter from './routes/health.js';

const MAX_REQUEST_BODY = '1mb'; // D10

// Builds the Express app without starting it, so tests can use it directly.
// Error handling, the 404 handler and the project routes are added in Phase 4.
export function createApp() {
  const app = express();
  app.use(express.json({ limit: MAX_REQUEST_BODY }));
  app.use('/api/health', healthRouter);
  return app;
}
