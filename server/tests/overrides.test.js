import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { app, cleanFile, FAKE, expectStandardError, googleFile, makeShop } from './shop.js';
import { Check } from '../src/models/Check.js';
import { Debt } from '../src/models/Debt.js';

const UNKNOWN_ID = '0123456789abcdef01234567';
const details = (extra = {}) => ({
  owner: 'Asha',
  reason: 'Database not ready',
  dueDate: '2026-12-21',
  ...extra,
});

let shop;
beforeEach(async () => {
  // Only Date is faked (D24). 18:00 UTC is 23:30 IST on 18 December.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-18T18:00:00Z') });
  shop = await makeShop();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a valid override (AC-37, D2)', () => {
  it('creates the debt and returns the same check with its new verdict', async () => {
    const check = await shop.check({ files: [cleanFile('a.js')] });
    expect(check.verdict).toBe('blocked');

    const res = await shop.override(check.id, details({ findingId: check.findings[0].id, owner: '  Asha ' }));

    expect(res.status).toBe(201);
    expect(res.body.check).toMatchObject({
      id: check.id,
      verdict: 'passed_with_notes',
      blockingReasons: [],
      score: 25,
    });
    expect(res.body.check.findings).toEqual([{ ...check.findings[0], covered: true }]);
    expect(res.body.debt).toMatchObject({
      checkId: check.id,
      findingType: 'missing_or_blank',
      severity: 'high',
      location: { targetEnvId: shop.prod.id, setting: 'DB_URL' },
      owner: 'Asha',
      reason: 'Database not ready',
      dueDate: '2026-12-21',
      status: 'open',
      isOverdue: false,
    });
    expect((await request(app).get(`/api/checks/${check.id}`)).body).toEqual(res.body.check);
  });

  it('stays blocked while another High finding is not covered', async () => {
    const check = await shop.check({ files: [googleFile('a.js')] });
    const env = check.findings.find((f) => f.kind === 'env');
    const res = await shop.override(check.id, details({ findingId: env.id }));
    expect(res.body.check.verdict).toBe('blocked');
    expect(res.body.check.blockingReasons).toEqual(['Google API key in a.js line 1']);
  });

  it('a secret in two files makes one debt listing both, and covers both findings (D22)', async () => {
    await shop.putEnv('Production', { DB_URL: false, API_KEY: false });
    const check = await shop.check({ files: [googleFile('a.js'), googleFile('b.js')] });
    const res = await shop.override(check.id, details({ findingId: check.findings[1].id }));
    expect(res.body.debt.location).toEqual({
      files: [
        { file: 'a.js', line: 1 },
        { file: 'b.js', line: 1 },
      ],
    });
    expect(res.body.check.findings.map((f) => f.covered)).toEqual([true, true]);
    expect(await Debt.countDocuments()).toBe(1);
  });
});

describe('refused overrides create no debt', () => {
  afterEach(async () => {
    expect(await Debt.countDocuments()).toBe(0);
  });

  it('AC-31: Critical is refused with its own message, even with no other fields', async () => {
    const check = await shop.check({ files: [{ name: 'a.js', content: `const k = "${FAKE.aws}";` }] });
    const critical = check.findings.find((f) => f.severity === 'critical');
    const res = await shop.override(check.id, { findingId: critical.id });
    expectStandardError(res, 400, 'findingId');
    expect(res.body.error.message).toMatch(/critical/i);
  });

  it('AC-32: Medium and Low are refused', async () => {
    await shop.putEnv('Production', { DB_URL: false, API_KEY: false });
    await shop.setRequired('DB_URL', false);
    await shop.putEnv('Production', { API_KEY: false });
    const check = await shop.check({ files: [{ name: 'a.js', content: `const k = "${FAKE.random}";` }] });
    expect(check.findings.map((f) => f.severity).sort()).toEqual(['low', 'medium']);
    for (const finding of check.findings) {
      const res = await shop.override(check.id, details({ findingId: finding.id }));
      expectStandardError(res, 400, 'findingId');
    }
  });

  it.each(['owner', 'reason', 'dueDate'])('AC-33: %s missing, blank or not text returns 400', async (field) => {
    const check = await shop.check();
    for (const value of [undefined, '', '   ', 5]) {
      const body = details({ findingId: check.findings[0].id, [field]: value });
      expectStandardError(await shop.override(check.id, body), 400, field);
    }
  });

  it('an owner or reason that is too long returns 400', async () => {
    const check = await shop.check();
    const findingId = check.findings[0].id;
    const longOwner = details({ findingId, owner: 'x'.repeat(101) });
    const longReason = details({ findingId, reason: 'x'.repeat(501) });
    expectStandardError(await shop.override(check.id, longOwner), 400, 'owner');
    expectStandardError(await shop.override(check.id, longReason), 400, 'reason');
  });

  it.each(['2026-12-17', '2026-12-22', 'tomorrow'])('AC-34: due date %s is rejected', async (dueDate) => {
    const check = await shop.check();
    const res = await shop.override(check.id, details({ findingId: check.findings[0].id, dueDate }));
    expectStandardError(res, 400, 'dueDate');
  });

  it('AC-35: a finding on an older check returns 409', async () => {
    const older = await shop.check();
    await shop.check();
    const res = await shop.override(older.id, details({ findingId: older.findings[0].id }));
    expectStandardError(res, 409, undefined);
  });

  it('bad and unknown ids, unknown fields and a bad body', async () => {
    const check = await shop.check();
    const findingId = check.findings[0].id;
    expectStandardError(await shop.override('nope', details({ findingId })), 400, 'id');
    expectStandardError(await shop.override(UNKNOWN_ID, details({ findingId })), 404, 'id');
    expectStandardError(await shop.override(check.id, details({ findingId: 'nope' })), 400, 'findingId');
    expectStandardError(await shop.override(check.id, details()), 400, 'findingId');
    expectStandardError(await shop.override(check.id, details({ findingId: UNKNOWN_ID })), 404, 'findingId');
    expectStandardError(await shop.override(check.id, details({ findingId, severity: 'low' })), 400, undefined);
    expectStandardError(await shop.override(check.id, [1]), 400, undefined);
  });
});

describe('due dates use the IST calendar (AC-34, D6)', () => {
  it.each(['2026-12-18', '2026-12-21'])('accepts %s at 23:30 IST on the 18th', async (dueDate) => {
    const check = await shop.check();
    const res = await shop.override(check.id, details({ findingId: check.findings[0].id, dueDate }));
    expect(res.status).toBe(201);
  });

  it('half an hour later it is the 19th in IST, so the 18th is refused', async () => {
    const check = await shop.check();
    vi.setSystemTime(new Date('2026-12-18T18:30:00Z'));
    const body = details({ findingId: check.findings[0].id, dueDate: '2026-12-18' });
    expectStandardError(await shop.override(check.id, body), 400, 'dueDate');
  });
});

describe('one open debt per problem (AC-36, D26)', () => {
  it('a second override returns 409, on the same check and on a later one', async () => {
    const check = await shop.check();
    const body = details({ findingId: check.findings[0].id });
    expect((await shop.override(check.id, body)).status).toBe(201);
    expectStandardError(await shop.override(check.id, body), 409, undefined);

    const later = await shop.check();
    const again = await shop.override(later.id, details({ findingId: later.findings[0].id }));
    expectStandardError(again, 409, undefined);
    expect(await Debt.countDocuments()).toBe(1);
  });

  it('two overrides at the same moment make one debt; the loser gets the same 409', async () => {
    const check = await shop.check();
    const body = details({ findingId: check.findings[0].id });
    // Both requests see "no open debt", so only the unique index can stop the second one.
    vi.spyOn(Debt, 'exists').mockResolvedValue(null);
    const results = await Promise.all([shop.override(check.id, body), shop.override(check.id, body)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409).body.error.message).toMatch(/open debt/);
    expect(await Debt.countDocuments()).toBe(1);
  });
});

it('a failure after the debt is saved leaves the check blocked, and the next check counts the debt', async () => {
  const check = await shop.check();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(Check, 'findByIdAndUpdate').mockRejectedValueOnce(new Error('lost'));

  const res = await shop.override(check.id, details({ findingId: check.findings[0].id }));

  expect(res.status).toBe(500);
  expect(await Debt.countDocuments()).toBe(1);
  expect((await request(app).get(`/api/checks/${check.id}`)).body.verdict).toBe('blocked');
  expect((await shop.check({ files: [cleanFile('a.js')] })).verdict).toBe('passed_with_notes');
});
