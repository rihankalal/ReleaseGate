import { Router } from 'express';
import { getCheck } from '../controllers/checks.js';
import { overrideFinding } from '../controllers/debts.js';
import { setExpected } from '../controllers/expected.js';
import { validateExpected, validateObjectId, validateOverride } from '../middleware/validate.js';
import { overrideTexts } from '../middleware/refuseSecrets.js';

const router = Router();

router.get('/:id', validateObjectId('id'), getCheck);
router.post('/:id/overrides', validateObjectId('id'), validateOverride, overrideTexts, overrideFinding);
router.put(
  '/:id/findings/:findingId/expected',
  validateObjectId('id'),
  validateObjectId('findingId'),
  validateExpected,
  setExpected,
);

export default router;
