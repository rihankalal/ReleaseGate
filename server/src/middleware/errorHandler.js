import { AppError } from '../errors.js';

const DUPLICATE_KEY_CODE = 11000;

// Fields whose unique index means "this name is taken". Maps index key to request field.
const DUPLICATE_FIELDS = Object.freeze({ nameKey: 'name' });

const DB_UNAVAILABLE_NAMES = new Set([
  'MongooseServerSelectionError',
  'MongoServerSelectionError',
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoNotConnectedError',
  'MongoTopologyClosedError',
]);

function isDbUnavailable(err) {
  return DB_UNAVAILABLE_NAMES.has(err?.name);
}

function duplicateField(err) {
  const key = Object.keys(err?.keyPattern ?? err?.keyValue ?? {})[0];
  return DUPLICATE_FIELDS[key] ?? key;
}

/** Works out { status, message, field } for any error. Never includes a stack trace. */
export function toErrorResponse(err) {
  if (err instanceof AppError) {
    return { status: err.status, message: err.message, field: err.field };
  }
  if (err?.type === 'entity.too.large') {
    return { status: 413, message: 'Request is larger than 1 MB' };
  }
  if (err?.type === 'entity.parse.failed') {
    return { status: 400, message: 'Request body is not valid JSON' };
  }
  if (err?.code === DUPLICATE_KEY_CODE) {
    const field = duplicateField(err);
    const message = field === 'name' ? 'A project with this name already exists' : 'This already exists';
    return { status: 409, message, field };
  }
  if (isDbUnavailable(err)) {
    return { status: 503, message: 'Database unavailable' };
  }
  return { status: 500, message: 'Something went wrong' };
}

// Express recognises an error handler by its four arguments.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const { status, message, field } = toErrorResponse(err);
  if (status === 500) {
    // Log the cause for the developer. Never the request body (AC-30).
    console.error(`[error] ${req.method} ${req.path}:`, err?.stack ?? err);
  }
  const error = field ? { message, field } : { message };
  res.status(status).json({ error });
}
