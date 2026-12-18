import { Router } from 'express';
import { getCheck } from '../controllers/checks.js';
import { overrideFinding } from '../controllers/debts.js';
import { validateObjectId, validateOverride } from '../middleware/validate.js';

const router = Router();

router.get('/:id', validateObjectId('id'), getCheck);
router.post('/:id/overrides', validateObjectId('id'), validateOverride, overrideFinding);

export default router;
