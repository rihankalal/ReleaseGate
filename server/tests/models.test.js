import { describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import { Check } from '../src/models/Check.js';
import { Debt } from '../src/models/Debt.js';

const id = () => new mongoose.Types.ObjectId();

function debtData(location, extra = {}) {
  return {
    projectId: id(),
    checkId: id(),
    findingType: 'missing_or_blank',
    fingerprint: 'p:t:missing_or_blank:DB_URL',
    location,
    severity: 'high',
    owner: 'Asha',
    reason: 'Waiting for the new database',
    dueDate: '2026-12-20',
    ...extra,
  };
}

const secretLocation = () => ({ files: [{ file: 'a.js', line: 3 }, { file: 'b.js', line: 7 }] });
const envLocation = () => ({ targetEnvId: id(), setting: 'DB_URL' });

describe('Debt.location', () => {
  it('saves a secret-shaped location (files)', async () => {
    const debt = await Debt.create(debtData(secretLocation(), { findingType: 'google_api_key' }));
    const raw = await Debt.collection.findOne({ _id: debt._id });
    expect(raw.location).toEqual({ files: [{ file: 'a.js', line: 3 }, { file: 'b.js', line: 7 }] });
  });

  it('saves an env-shaped location (targetEnvId and setting)', async () => {
    const location = envLocation();
    const debt = await Debt.create(debtData(location));
    const raw = await Debt.collection.findOne({ _id: debt._id });
    expect(raw.location).toEqual(location);
  });

  it.each([
    ['an extra field on the location', { ...envLocation(), snippet: 'const x = 1' }],
    ['an extra field on a file', { files: [{ file: 'a.js', line: 1, snippet: 'const x = 1' }] }],
  ])('throws for %s and stores nothing', async (_label, location) => {
    await expect(Debt.create(debtData(location))).rejects.toThrow();
    expect(await Debt.countDocuments()).toBe(0);
  });

  it.each([
    ['both shapes', { ...secretLocation(), ...envLocation() }],
    ['neither shape', {}],
    ['a setting without a target', { setting: 'DB_URL' }],
    ['a target without a setting', { targetEnvId: id() }],
    ['an empty files list', { files: [] }],
  ])('fails validation for %s', async (_label, location) => {
    await expect(Debt.create(debtData(location))).rejects.toThrow(/location/);
    expect(await Debt.countDocuments()).toBe(0);
  });
});

describe('Debt: one open debt per problem (AC-36)', () => {
  it('refuses a second open debt with the same project and fingerprint', async () => {
    const first = debtData(envLocation());
    await Debt.create(first);
    await expect(
      Debt.create({ ...debtData(envLocation()), projectId: first.projectId }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('allows an open debt when the earlier one is closed', async () => {
    const first = debtData(envLocation(), { status: 'closed', closeReason: 'fixed', closedAt: new Date() });
    await Debt.create(first);
    await Debt.create({ ...debtData(envLocation()), projectId: first.projectId });
    expect(await Debt.countDocuments()).toBe(2);
  });
});

describe('Check findings', () => {
  const finding = (extra = {}) => ({
    kind: 'secret',
    type: 'aws_access_key_id',
    severity: 'critical',
    file: 'a.js',
    line: 1,
    masked: 'AKIA****',
    fingerprint: 'f'.repeat(64),
    fix: 'Revoke it.',
    covered: false,
    ...extra,
  });
  const checkData = (findings) => ({
    projectId: id(),
    sourceEnvId: id(),
    targetEnvId: id(),
    filesChecked: ['a.js'],
    findings,
    score: 40,
    verdict: 'blocked',
    blockingReasons: ['AWS access key ID in a.js line 1'],
  });

  it('saves a finding and gives it its own id', async () => {
    const check = await Check.create(checkData([finding()]));
    const json = check.toJSON();
    expect(json.findings[0]).toEqual({ id: expect.stringMatching(/^[0-9a-f]{24}$/), ...finding() });
  });

  it('throws for a finding with an extra field such as value, and stores nothing', async () => {
    await expect(Check.create(checkData([finding({ value: 'raw-secret' })]))).rejects.toThrow();
    expect(await Check.countDocuments()).toBe(0);
  });
});
