import { badRequest } from '../errors.js';

export const MAX_PROJECT_NAME_LENGTH = 100;
export const MAX_ENVIRONMENT_NAME_LENGTH = 50;

const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;
const SETTING_FIELDS = ['name', 'required'];
const ENVIRONMENT_KEY_FIELDS = ['name', 'isBlank'];
const ENVIRONMENT_BODY_FIELDS = ['keys'];
// Same rule as the client's parseEnv.
const SETTING_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ENVIRONMENT_NAME_PATTERN = new RegExp(`^[A-Za-z0-9 _-]{1,${MAX_ENVIRONMENT_NAME_LENGTH}}$`);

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

/** The :name in /environments/:name. Not echoed back in the message. */
export function validateEnvironmentName(req, res, next) {
  const name = (req.params.name ?? '').trim();
  if (!ENVIRONMENT_NAME_PATTERN.test(name)) {
    next(
      badRequest(
        `Environment name must be 1-${MAX_ENVIRONMENT_NAME_LENGTH} characters: letters, digits, spaces, - or _`,
        'name',
      ),
    );
    return;
  }
  next();
}

// Messages below name only a position, never anything the client sent, so a value
// sent by mistake can never be echoed back in an error.
function environmentKeyProblem(item, index) {
  if (!isPlainObject(item)) return `keys[${index}] must be an object`;
  const fields = Object.keys(item);
  if (fields.some((field) => !ENVIRONMENT_KEY_FIELDS.includes(field))) {
    return `keys[${index}] may only have the fields name and isBlank. Setting values must never be sent`;
  }
  if (typeof item.name !== 'string' || !SETTING_NAME_PATTERN.test(item.name)) {
    return `keys[${index}].name must be a setting name: letters, digits and _, not starting with a digit`;
  }
  if (typeof item.isBlank !== 'boolean') return `keys[${index}].isBlank must be true or false`;
  return null;
}

/** PUT /api/projects/:id/environments/:name: exactly { keys: [{ name, isBlank }] } (AC-9). */
export function validatePutEnvironment(req, res, next) {
  const body = req.body;
  if (!isPlainObject(body) || Object.keys(body).some((f) => !ENVIRONMENT_BODY_FIELDS.includes(f))) {
    next(badRequest('Request body must be exactly { keys: [{ name, isBlank }] }', 'keys'));
    return;
  }
  if (!Array.isArray(body.keys)) {
    next(badRequest('keys must be a list of { name, isBlank }', 'keys'));
    return;
  }
  const seen = new Set();
  for (const [index, item] of body.keys.entries()) {
    const problem = environmentKeyProblem(item, index);
    if (problem) {
      next(badRequest(problem, 'keys'));
      return;
    }
    if (seen.has(item.name)) {
      next(badRequest(`keys[${index}] repeats a setting name listed earlier`, 'keys'));
      return;
    }
    seen.add(item.name);
  }
  next();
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
