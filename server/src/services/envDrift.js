// envDrift compares a source and a target environment (DESIGN §3, D1, D23, D29).
// Pure: no database, no Express, no clock. Environments are plain { id, keys: [{ name, isBlank }] }.

import { SEVERITY, SEVERITY_RANK } from './severity.js';

export const ENV_FINDING = Object.freeze({
  MISSING_OR_BLANK: 'missing_or_blank',
  OPTIONAL_MISSING: 'optional_missing',
  EXTRA_IN_TARGET: 'extra_in_target',
});

const SEVERITY_OF = Object.freeze({
  [ENV_FINDING.MISSING_OR_BLANK]: SEVERITY.HIGH,
  [ENV_FINDING.OPTIONAL_MISSING]: SEVERITY.LOW,
  [ENV_FINDING.EXTRA_IN_TARGET]: SEVERITY.LOW,
});

const FIX = Object.freeze({
  [ENV_FINDING.MISSING_OR_BLANK]:
    'Add this setting to the target environment with a value. If the app no longer needs it, mark it optional.',
  [ENV_FINDING.OPTIONAL_MISSING]:
    'This optional setting is in the source but not the target. Add it if the target needs it.',
  [ENV_FINDING.EXTRA_IN_TARGET]:
    'This setting is in the target but not the source. Check it is still needed, or add it to the source.',
});

/** D1: project, target environment, type and setting. Readable: nothing in it is secret. */
export function envFingerprint(projectId, targetEnvId, type, setting) {
  return `${projectId}:${targetEnvId}:${type}:${setting}`;
}

function assertEnvironment(env, label) {
  if (!env || !Array.isArray(env.keys)) {
    throw new TypeError(`envDrift needs a ${label} environment with a keys list`);
  }
}

/** name -> isBlank */
const keyMap = (env) => new Map(env.keys.map((key) => [key.name, key.isBlank]));

/**
 * @param {string} projectId
 * @param {{ name: string, required: boolean }[]} settings the project's settings
 * @param {{ id: string, keys: { name: string, isBlank: boolean }[] }} sourceEnv
 * @param {{ id: string, keys: { name: string, isBlank: boolean }[] }} targetEnv
 * @returns {{ kind: 'env', type: string, severity: string, setting: string,
 *   fingerprint: string, fix: string }[]} most severe first, then by setting name
 */
export function envDrift(projectId, settings, sourceEnv, targetEnv) {
  if (!projectId) throw new TypeError('envDrift needs a project id');
  if (!Array.isArray(settings)) throw new TypeError('envDrift needs the project settings');
  assertEnvironment(sourceEnv, 'source');
  assertEnvironment(targetEnv, 'target');
  if (!targetEnv.id) throw new TypeError('envDrift needs the target environment id');

  const requiredByName = new Map(settings.map((s) => [s.name, s.required]));
  // A name missing from settings is treated as required: safe by default, as in D5.
  const isRequired = (name) => requiredByName.get(name) ?? true;
  const source = keyMap(sourceEnv);
  const target = keyMap(targetEnv);
  const allNames = new Set([...requiredByName.keys(), ...source.keys(), ...target.keys()]);

  const typesFor = (name) => {
    const types = [];
    // D23: every required setting, whether or not it is in the source.
    if (isRequired(name) && (!target.has(name) || target.get(name))) {
      types.push(ENV_FINDING.MISSING_OR_BLANK);
    }
    if (!isRequired(name) && source.has(name) && !target.has(name)) {
      types.push(ENV_FINDING.OPTIONAL_MISSING);
    }
    if (target.has(name) && !source.has(name)) types.push(ENV_FINDING.EXTRA_IN_TARGET);
    return types;
  };

  // D29: one finding per setting, at its highest severity.
  const mostSevere = (types) =>
    types.reduce((best, type) =>
      SEVERITY_RANK[SEVERITY_OF[type]] > SEVERITY_RANK[SEVERITY_OF[best]] ? type : best,
    );

  return [...allNames]
    .map((name) => ({ name, types: typesFor(name) }))
    .filter(({ types }) => types.length > 0)
    .map(({ name, types }) => {
      const type = mostSevere(types);
      return {
        kind: 'env',
        type,
        severity: SEVERITY_OF[type],
        setting: name,
        fingerprint: envFingerprint(String(projectId), String(targetEnv.id), type, name),
        fix: FIX[type],
      };
    })
    .sort(
      (a, b) =>
        SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || a.setting.localeCompare(b.setting),
    );
}

/**
 * D21: is the setting in any of the project's environments? A blank entry counts (AC-67).
 * @param {string} settingName
 * @param {{ keys: { name: string }[] }[]} environments
 */
export function isInAnyEnvironment(settingName, environments) {
  return environments.some((env) => env.keys.some((key) => key.name === settingName));
}
