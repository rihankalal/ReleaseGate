import { Router } from 'express';
import {
  createProject,
  listProjects,
  getProject,
  updateSettings,
} from '../controllers/projects.js';
import { putEnvironment } from '../controllers/environments.js';
import {
  validateObjectId,
  validateCreateProject,
  validateUpdateSettings,
  validateEnvironmentName,
  validatePutEnvironment,
} from '../middleware/validate.js';

const router = Router();

router.post('/', validateCreateProject, createProject);
router.get('/', listProjects);
router.get('/:id', validateObjectId('id'), getProject);
router.put('/:id/settings', validateObjectId('id'), validateUpdateSettings, updateSettings);
router.put(
  '/:id/environments/:name',
  validateObjectId('id'),
  validateEnvironmentName,
  validatePutEnvironment,
  putEnvironment,
);

export default router;
