import { badRequest } from '../errors.js';

export const MAX_PROJECT_NAME_LENGTH = 100;

const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;
const SETTING_FIELDS = ['name', 'required'];

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Rejects a malformed id before any query runs (AC-49). */
export function validateObjectId(param) {
  return (req, res, next) => {
    if (!OBJECT_ID_PATTERN.test(req.params[param] ?? '')) {
      next(badRequest(`"${req.params[param]}" is not a valid id`, param));
      return;
    }
    next();
  };
}

/** POST /api/projects: { name } (AC-2). */
export function validateCreateProject(req, res, next) {
  const body = req.body ?? {};
  if (!isPlainObject(body)) {
    next(badRequest('Request body must be a JSON object'));
    return;
  }
  const { name } = body;
  if (typeof name !== 'string' || name.trim() === '') {
    next(badRequest('Project name is required', 'name'));
    return;
  }
  if (name.trim().length > MAX_PROJECT_NAME_LENGTH) {
    next(badRequest(`Project name must be at most ${MAX_PROJECT_NAME_LENGTH} characters`, 'name'));
    return;
  }
  next();
}

function settingProblem(item, index) {
  if (!isPlainObject(item)) return `settings[${index}] must be an object`;
  const extra = Object.keys(item).filter((key) => !SETTING_FIELDS.includes(key));
  if (extra.length > 0) return `settings[${index}] has unknown field "${extra[0]}"`;
  if (typeof item.name !== 'string' || item.name.trim() === '') {
    return `settings[${index}].name must be a non-empty string`;
  }
  if (typeof item.required !== 'boolean') return `settings[${index}].required must be true or false`;
  return null;
}

/** PUT /api/projects/:id/settings: { settings: [{ name, required }] } (AC-5). */
export function validateUpdateSettings(req, res, next) {
  const settings = req.body?.settings;
  if (!Array.isArray(settings) || settings.length === 0) {
    next(badRequest('settings must be a non-empty list of { name, required }', 'settings'));
    return;
  }
  const seen = new Set();
  for (const [index, item] of settings.entries()) {
    const problem = settingProblem(item, index);
    if (problem) {
      next(badRequest(problem, 'settings'));
      return;
    }
    if (seen.has(item.name)) {
      next(badRequest(`Setting "${item.name}" is listed more than once`, 'settings'));
      return;
    }
    seen.add(item.name);
  }
  next();
}
