import { describe, it, expect } from 'vitest';
import {
  addDays,
  closeReasonFor,
  isDueDateAllowed,
  locationFor,
  newFilesFor,
} from '../src/services/debtRules.js';

const TODAY = '2026-12-18';

describe('isDueDateAllowed (AC-34, D6)', () => {
  it.each(['2026-12-18', '2026-12-19', '2026-12-21'])('accepts %s', (date) => {
    expect(isDueDateAllowed(date, TODAY)).toBe(true);
  });

  it.each(['2026-12-17', '2026-12-22', '2027-12-19', '', '18-12-2026', '2026-12-18T00:00', null, 20261218])(
    'rejects %s',
    (date) => {
      expect(isDueDateAllowed(date, TODAY)).toBe(false);
    },
  );

  it('works across a year end', () => {
    expect(isDueDateAllowed('2027-01-02', '2026-12-30')).toBe(true);
    expect(isDueDateAllowed('2027-01-03', '2026-12-30')).toBe(false);
  });

  it('rejects a date that does not exist, even when its text falls in the range', () => {
    expect(isDueDateAllowed('2027-02-30', '2027-02-27')).toBe(false);
    expect(isDueDateAllowed('2027-03-02', '2027-02-27')).toBe(true);
  });
});

it('addDays goes forwards and backwards', () => {
  expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  expect(addDays('2027-01-01', -2)).toBe('2026-12-30');
});

const secret = (file, line, fingerprint = 'f1') => ({ kind: 'secret', file, line, fingerprint });

describe('locationFor (D22)', () => {
  it('lists every file with the same fingerprint, once each', () => {
    const findings = [secret('a.js', 1), secret('a.js', 9), secret('b.js', 4), secret('c.js', 2, 'other')];
    expect(locationFor(findings[2], { findings, targetEnvId: 't1' })).toEqual({
      files: [
        { file: 'a.js', line: 1 },
        { file: 'b.js', line: 4 },
      ],
    });
  });

  it('is the target and setting for an env finding', () => {
    const finding = { kind: 'env', setting: 'DB_URL', fingerprint: 'e1' };
    expect(locationFor(finding, { findings: [finding], targetEnvId: 't1' })).toEqual({
      targetEnvId: 't1',
      setting: 'DB_URL',
    });
  });
});

describe('newFilesFor (D33)', () => {
  const debt = { fingerprint: 'f1', location: { files: [{ file: 'a.js', line: 1 }] } };

  it('returns files not listed yet', () => {
    const findings = [secret('a.js', 3), secret('b.js', 4), secret('c.js', 5, 'other')];
    expect(newFilesFor(debt, findings)).toEqual([{ file: 'b.js', line: 4 }]);
  });

  it('returns nothing for env debt', () => {
    const env = { fingerprint: 'e1', location: { targetEnvId: 't1', setting: 'DB_URL' } };
    expect(newFilesFor(env, [{ kind: 'env', setting: 'DB_URL', fingerprint: 'e1' }])).toEqual([]);
  });
});

describe('closeReasonFor', () => {
  const env = (keys, id = 't1') => ({ id, keys });
  const base = {
    findings: [],
    filesChecked: [],
    filesRemoved: [],
    settings: [],
    environments: [],
    target: env([]),
  };
  const secretDebt = {
    fingerprint: 'f1',
    location: {
      files: [
        { file: 'a.js', line: 1 },
        { file: 'b.js', line: 2 },
      ],
    },
  };
  const envDebt = { fingerprint: 'e1', location: { targetEnvId: 't1', setting: 'DB_URL' } };

  it.each([
    ['all files submitted and clean', { filesChecked: ['a.js', 'b.js'] }, 'fixed'],
    ['one submitted, one removed', { filesChecked: ['a.js'], filesRemoved: ['b.js'] }, 'file_removed'],
    ['all removed', { filesChecked: ['z.js'], filesRemoved: ['a.js', 'b.js'] }, 'file_removed'],
    ['one file left out', { filesChecked: ['a.js'] }, null],
    ['no files', {}, null],
    ['still found elsewhere', { filesChecked: ['a.js', 'b.js', 'c.js'], findings: [secret('c.js', 1)] }, null],
  ])('secret debt, %s', (_, context, expected) => {
    expect(closeReasonFor(secretDebt, { ...base, ...context })).toBe(expected);
  });

  const required = [{ name: 'DB_URL', required: true }];
  const optional = [{ name: 'DB_URL', required: false }];
  const filled = [{ name: 'DB_URL', isBlank: false }];
  const blank = [{ name: 'DB_URL', isBlank: true }];

  it.each([
    ['filled in the target', { settings: required, target: env(filled) }, 'fixed'],
    ['blank in the target', { settings: required, target: env(blank) }, null],
    ['filled in a different target', { settings: required, target: env(filled, 't2') }, null],
    ['optional and in no environment', { settings: optional, environments: [env([])] }, 'setting_removed'],
    ['optional but blank elsewhere', { settings: optional, environments: [env(blank, 't2')] }, null],
    ['required and in no environment', { settings: required, environments: [env([])] }, null],
    ['unknown to the project counts as required', { environments: [env([])] }, null],
    ['removed, but a different target', { settings: optional, target: env([], 't2') }, null],
  ])('env debt, %s', (_, context, expected) => {
    expect(closeReasonFor(envDebt, { ...base, ...context })).toBe(expected);
  });
});
