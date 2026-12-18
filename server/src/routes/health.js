import { Router } from 'express';
import { isDbConnected } from '../db.js';

const router = Router();

// GET /api/health: is the server up, and can it reach the database?
router.get('/', (req, res) => {
  if (!isDbConnected()) {
    res.status(503).json({ error: { message: 'Database unavailable' } });
    return;
  }
  res.status(200).json({ status: 'ok', database: 'connected' });
});

export default router;
