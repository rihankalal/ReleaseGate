import { Router } from 'express';
import {
  createProject,
  listProjects,
  getProject,
  updateSettings,
} from '../controllers/projects.js';
import { putEnvironment } from '../controllers/environments.js';
import { runCheck, listChecks } from '../controllers/checks.js';
import { listDebts } from '../controllers/debts.js';
import {
  validateObjectId,
  validateCreateProject,
  validateUpdateSettings,
  validateEnvironmentName,
  validatePutEnvironment,
  validateRunCheck,
} from '../middleware/validate.js';
import { environmentTexts, fileNames, projectName, settingNames } from '../middleware/refuseSecrets.js';

const router = Router();

router.post('/', validateCreateProject, projectName, createProject);
router.get('/', listProjects);
router.get('/:id', validateObjectId('id'), getProject);
router.put('/:id/settings', validateObjectId('id'), validateUpdateSettings, settingNames, updateSettings);
router.put(
  '/:id/environments/:name',
  validateObjectId('id'),
  validateEnvironmentName,
  validatePutEnvironment,
  environmentTexts,
  putEnvironment,
);
router.post('/:id/checks', validateObjectId('id'), validateRunCheck, fileNames, runCheck);
router.get('/:id/checks', validateObjectId('id'), listChecks);
router.get('/:id/debts', validateObjectId('id'), listDebts);

export default router;
