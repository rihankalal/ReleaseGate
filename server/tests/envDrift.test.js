import { describe, it, expect } from 'vitest';
import { envDrift, envFingerprint, isInAnyEnvironment } from '../src/services/envDrift.js';

const PROJECT = 'p1';
const env = (id, keys) => ({ id, keys: Object.entries(keys).map(([name, isBlank]) => ({ name, isBlank })) });
const req = (...names) => names.map((name) => ({ name, required: true }));
const opt = (...names) => names.map((name) => ({ name, required: false }));
const brief = (findings) => findings.map(({ type, severity, setting }) => ({ type, severity, setting }));

describe('envDrift: required settings (AC-20, AC-69, D23)', () => {
  it('a required setting missing from the target is High missing_or_blank', () => {
    const findings = envDrift(PROJECT, req('DB_URL'), env('dev', { DB_URL: false }), env('prod', {}));
    expect(brief(findings)).toEqual([{ type: 'missing_or_blank', severity: 'high', setting: 'DB_URL' }]);
  });

  it('a required setting blank in the target is High missing_or_blank', () => {
    const findings = envDrift(
      PROJECT,
      req('DB_URL'),
      env('dev', { DB_URL: false }),
      env('prod', { DB_URL: true }),
    );
    expect(brief(findings)).toEqual([{ type: 'missing_or_blank', severity: 'high', setting: 'DB_URL' }]);
  });

  it('AC-69: a required setting in neither environment is still High', () => {
    const findings = envDrift(PROJECT, req('DB_URL', 'API_KEY'), env('dev', { API_KEY: false }), env('prod', { API_KEY: false }));
    expect(brief(findings)).toEqual([{ type: 'missing_or_blank', severity: 'high', setting: 'DB_URL' }]);
  });

  it('a source setting not in the project settings is treated as required', () => {
    const findings = envDrift(PROJECT, [], env('dev', { NEW_ONE: false }), env('prod', {}));
    expect(brief(findings)).toEqual([{ type: 'missing_or_blank', severity: 'high', setting: 'NEW_ONE' }]);
  });
});

describe('envDrift: Low findings (AC-21)', () => {
  it('an optional setting in the source and missing from the target is Low optional_missing', () => {
    const findings = envDrift(PROJECT, opt('SENTRY_DSN'), env('dev', { SENTRY_DSN: false }), env('prod', {}));
    expect(brief(findings)).toEqual([{ type: 'optional_missing', severity: 'low', setting: 'SENTRY_DSN' }]);
  });

  it('a setting in the target but not the source is Low extra_in_target', () => {
    const findings = envDrift(PROJECT, opt('DEBUG'), env('dev', {}), env('prod', { DEBUG: false }));
    expect(brief(findings)).toEqual([{ type: 'extra_in_target', severity: 'low', setting: 'DEBUG' }]);
  });

  it('an optional setting in neither environment gives nothing', () => {
    expect(envDrift(PROJECT, opt('SENTRY_DSN'), env('dev', {}), env('prod', {}))).toEqual([]);
  });

  it('an optional setting blank in the target gives nothing', () => {
    const findings = envDrift(
      PROJECT,
      opt('SENTRY_DSN'),
      env('dev', { SENTRY_DSN: false }),
      env('prod', { SENTRY_DSN: true }),
    );
    expect(findings).toEqual([]);
  });

  it('identical, filled environments give no findings', () => {
    const keys = { DB_URL: false, API_KEY: false };
    expect(envDrift(PROJECT, req('DB_URL', 'API_KEY'), env('dev', keys), env('prod', keys))).toEqual([]);
  });
});

describe('envDrift: one finding per setting (D29)', () => {
  it('a required setting blank in the target and not in the source gives only High missing_or_blank', () => {
    const findings = envDrift(PROJECT, req('DB_URL'), env('dev', {}), env('prod', { DB_URL: true }));
    expect(brief(findings)).toEqual([{ type: 'missing_or_blank', severity: 'high', setting: 'DB_URL' }]);
  });

  it('sorts most severe first, then by setting name', () => {
    const findings = envDrift(
      PROJECT,
      [...req('Z_REQ', 'A_REQ'), ...opt('OPT', 'EXTRA')],
      env('dev', { OPT: false }),
      env('prod', { EXTRA: false }),
    );
    expect(findings.map((f) => f.setting)).toEqual(['A_REQ', 'Z_REQ', 'EXTRA', 'OPT']);
  });

  it('every finding has kind env, a fix and nothing else', () => {
    const [finding] = envDrift(PROJECT, req('DB_URL'), env('dev', {}), env('prod', {}));
    expect(Object.keys(finding).sort()).toEqual(['fingerprint', 'fix', 'kind', 'setting', 'severity', 'type']);
    expect(finding.kind).toBe('env');
    expect(finding.fix.length).toBeGreaterThan(10);
  });
});

describe('envDrift: fingerprints (AC-22)', () => {
  const fingerprintOf = (projectId, targetId, settings, source, target) =>
    envDrift(projectId, settings, env('dev', source), env(targetId, target))[0].fingerprint;

  it('is project:target:type:setting', () => {
    expect(fingerprintOf(PROJECT, 'prod', req('DB_URL'), {}, {})).toBe('p1:prod:missing_or_blank:DB_URL');
    expect(envFingerprint('p1', 'prod', 'missing_or_blank', 'DB_URL')).toBe('p1:prod:missing_or_blank:DB_URL');
  });

  it('is the same for the same project, target, type and setting, whatever the source', () => {
    const a = fingerprintOf(PROJECT, 'prod', req('DB_URL'), {}, {});
    const b = envDrift(PROJECT, req('DB_URL'), env('staging', { DB_URL: false }), env('prod', { DB_URL: true }))[0].fingerprint;
    expect(b).toBe(a);
  });

  it('changes when the project, target, type or setting changes', () => {
    const base = fingerprintOf(PROJECT, 'prod', req('DB_URL'), {}, {});
    expect(fingerprintOf('p2', 'prod', req('DB_URL'), {}, {})).not.toBe(base);
    expect(fingerprintOf(PROJECT, 'staging', req('DB_URL'), {}, {})).not.toBe(base);
    expect(fingerprintOf(PROJECT, 'prod', req('API_KEY'), {}, {})).not.toBe(base);
    expect(fingerprintOf(PROJECT, 'prod', opt('DB_URL'), { DB_URL: false }, {})).not.toBe(base);
  });
});

describe('envDrift: input', () => {
  it.each([
    ['no project id', () => envDrift('', [], env('a', {}), env('b', {}))],
    ['settings not a list', () => envDrift(PROJECT, null, env('a', {}), env('b', {}))],
    ['no source', () => envDrift(PROJECT, [], undefined, env('b', {}))],
    ['no target', () => envDrift(PROJECT, [], env('a', {}), undefined)],
    ['no target id', () => envDrift(PROJECT, [], env('a', {}), { keys: [] })],
  ])('throws a TypeError for %s', (_label, call) => {
    expect(call).toThrow(TypeError);
  });
});

describe('isInAnyEnvironment (D21)', () => {
  const environments = [env('dev', { DB_URL: false }), env('prod', { OLD_FLAG: true })];

  it('is true when the setting is filled in any environment', () => {
    expect(isInAnyEnvironment('DB_URL', environments)).toBe(true);
  });

  it('is true when the setting is only blank somewhere (AC-67)', () => {
    expect(isInAnyEnvironment('OLD_FLAG', environments)).toBe(true);
  });

  it('is false when no environment has it', () => {
    expect(isInAnyEnvironment('GONE', environments)).toBe(false);
    expect(isInAnyEnvironment('GONE', [])).toBe(false);
  });
});
