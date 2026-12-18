import { Router } from 'express';
import { getCheck } from '../controllers/checks.js';
import { validateObjectId } from '../middleware/validate.js';

const router = Router();

router.get('/:id', validateObjectId('id'), getCheck);

export default router;
