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

// Check limits (D10): "20 files, 200 KB each, 1 MB total per check".
// The 1 MB total is the JSON body limit in app.js (413); these two give 400.
export const MAX_FILES_PER_CHECK = 20;
export const MAX_FILE_BYTES = 200 * 1024;
export const MAX_FILE_NAME_LENGTH = 200;
const CHECK_BODY_FIELDS = ['sourceEnvId', 'targetEnvId', 'files', 'removedFiles'];
const FILE_FIELDS = ['name', 'content'];

const isFileName = (value) =>
  typeof value === 'string' && value.trim() !== '' && value.length <= MAX_FILE_NAME_LENGTH;

function envIdProblem(body, field) {
  if (body[field] === undefined || body[field] === null || body[field] === '') {
    return badRequest(`${field} is required: choose an environment`, field);
  }
  if (typeof body[field] !== 'string' || !OBJECT_ID_PATTERN.test(body[field])) {
    return badRequest(`${field} is not a valid id`, field);
  }
  return null;
}

// Messages name only positions and fields, never file content or names sent.
function filesProblem(files) {
  if (!Array.isArray(files)) return badRequest('files must be a list of { name, content }', 'files');
  if (files.length > MAX_FILES_PER_CHECK) {
    return badRequest(`A check can include at most ${MAX_FILES_PER_CHECK} files`, 'files');
  }
  const seen = new Set();
  for (const [index, file] of files.entries()) {
    if (!isPlainObject(file) || Object.keys(file).some((field) => !FILE_FIELDS.includes(field))) {
      return badRequest(`files[${index}] must be exactly { name, content }`, 'files');
    }
    if (!isFileName(file.name)) {
      return badRequest(`files[${index}].name must be 1-${MAX_FILE_NAME_LENGTH} characters`, 'files');
    }
    if (typeof file.content !== 'string') {
      return badRequest(`files[${index}].content must be text`, 'files');
    }
    if (Buffer.byteLength(file.content, 'utf8') > MAX_FILE_BYTES) {
      return badRequest(`files[${index}] is larger than 200 KB`, 'files');
    }
    if (seen.has(file.name)) return badRequest(`files[${index}] repeats a file name`, 'files');
    seen.add(file.name);
  }
  return null;
}

// D14: removed files need at least one submitted file, and can't also be submitted.
function removedFilesProblem(removedFiles, files) {
  if (!Array.isArray(removedFiles) || !removedFiles.every(isFileName)) {
    return badRequest(
      `removedFiles must be a list of file names, 1-${MAX_FILE_NAME_LENGTH} characters each`,
      'removedFiles',
    );
  }
  if (new Set(removedFiles).size !== removedFiles.length) {
    return badRequest('removedFiles lists a file name more than once', 'removedFiles');
  }
  if (removedFiles.length > 0 && files.length === 0) {
    return badRequest('removedFiles needs at least one submitted file in the same check', 'removedFiles');
  }
  const submitted = new Set(files.map((file) => file.name));
  if (removedFiles.some((name) => submitted.has(name))) {
    return badRequest('A file cannot be both submitted and listed in removedFiles', 'removedFiles');
  }
  return null;
}

/** POST /api/projects/:id/checks (DESIGN Flow B step 1; D10, D14, D15). */
export function validateRunCheck(req, res, next) {
  const body = req.body;
  if (!isPlainObject(body) || Object.keys(body).some((f) => !CHECK_BODY_FIELDS.includes(f))) {
    next(badRequest('Request body may only contain sourceEnvId, targetEnvId, files and removedFiles'));
    return;
  }
  const files = body.files ?? [];
  const removedFiles = body.removedFiles ?? [];
  const problem =
    envIdProblem(body, 'sourceEnvId') ??
    envIdProblem(body, 'targetEnvId') ??
    (body.sourceEnvId.toLowerCase() === body.targetEnvId.toLowerCase()
      ? badRequest('Source and target must be different environments', 'targetEnvId')
      : null) ??
    filesProblem(files) ??
    removedFilesProblem(removedFiles, files);
  next(problem ?? undefined);
}

const OVERRIDE_BODY_FIELDS = ['findingId', 'owner', 'reason', 'dueDate'];

/**
 * POST /api/checks/:id/overrides: the body's shape and findingId only. The controller checks
 * owner, reason and dueDate, after it knows the finding can be overridden at all (Flow C).
 */
export function validateOverride(req, res, next) {
  const body = req.body;
  if (!isPlainObject(body) || Object.keys(body).some((f) => !OVERRIDE_BODY_FIELDS.includes(f))) {
    next(badRequest('Request body may only contain findingId, owner, reason and dueDate'));
    return;
  }
  if (typeof body.findingId !== 'string' || !OBJECT_ID_PATTERN.test(body.findingId)) {
    next(badRequest('findingId is required and must be a valid id', 'findingId'));
    return;
  }
  next();
}

/** PUT /api/checks/:id/findings/:findingId/expected: exactly { expected: true | false } (D35). */
export function validateExpected(req, res, next) {
  const body = req.body;
  if (!isPlainObject(body) || Object.keys(body).some((field) => field !== 'expected')) {
    next(badRequest('Request body must be exactly { expected: true or false }'));
    return;
  }
  next(typeof body.expected === 'boolean' ? undefined : badRequest('expected must be true or false', 'expected'));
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
