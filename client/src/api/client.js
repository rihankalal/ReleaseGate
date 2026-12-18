// Every call to the server goes through request(), so every screen gets errors the same way.

export class ApiError extends Error {
  /**
   * @param {string} message safe to show to the user
   * @param {{ status?: number, field?: string }} [details]
   */
  constructor(message, { status, field } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.field = field;
  }
}

const UNREACHABLE = 'Could not reach the server. Check it is running, then try again.';

/**
 * @param {string} method
 * @param {string} path starts with /api
 * @param {object} [body] sent as JSON
 * @returns {Promise<any>} the response body
 * @throws {ApiError}
 */
export async function request(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      ...(body !== undefined && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch {
    throw new ApiError(UNREACHABLE);
  }

  // The dev proxy answers with an empty 500 or 502 when the server is down, so the body may not be JSON.
  const data = await res.json().catch(() => null);
  if (res.ok && data !== null) return data;
  if (data?.error?.message) {
    throw new ApiError(data.error.message, { status: res.status, field: data.error.field });
  }
  throw new ApiError(UNREACHABLE, { status: res.status });
}

const id = encodeURIComponent;

export const api = Object.freeze({
  listProjects: () => request('GET', '/api/projects'),
  createProject: (name) => request('POST', '/api/projects', { name }),
  getProject: (projectId) => request('GET', `/api/projects/${id(projectId)}`),
  updateSettings: (projectId, settings) =>
    request('PUT', `/api/projects/${id(projectId)}/settings`, { settings }),
  // keys come from parseEnv: names and isBlank only, never values.
  saveEnvironment: (projectId, name, keys) =>
    request('PUT', `/api/projects/${id(projectId)}/environments/${id(name)}`, { keys }),
  runCheck: (projectId, check) => request('POST', `/api/projects/${id(projectId)}/checks`, check),
  listChecks: (projectId) => request('GET', `/api/projects/${id(projectId)}/checks`),
  listDebts: (projectId) => request('GET', `/api/projects/${id(projectId)}/debts`),
  getCheck: (checkId) => request('GET', `/api/checks/${id(checkId)}`),
  overrideFinding: (checkId, override) =>
    request('POST', `/api/checks/${id(checkId)}/overrides`, override),
  setExpected: (checkId, findingId, expected) =>
    request('PUT', `/api/checks/${id(checkId)}/findings/${id(findingId)}/expected`, { expected }),
});
