import { Router } from 'express';
import {
  createProject,
  listProjects,
  getProject,
  updateSettings,
} from '../controllers/projects.js';
import {
  validateObjectId,
  validateCreateProject,
  validateUpdateSettings,
} from '../middleware/validate.js';

const router = Router();

router.post('/', validateCreateProject, createProject);
router.get('/', listProjects);
router.get('/:id', validateObjectId('id'), getProject);
router.put('/:id/settings', validateObjectId('id'), validateUpdateSettings, updateSettings);

export default router;
