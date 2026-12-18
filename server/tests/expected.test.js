import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { app, cleanFile, expectStandardError, FAKE, googleFile, makeShop } from './shop.js';
import { Check } from '../src/models/Check.js';
import { Debt } from '../src/models/Debt.js';
import { todayIST } from '../src/services/clock.js';

const UNKNOWN_ID = '0123456789abcdef01234567';
const scanned = { files: [cleanFile('a.js')] };

let shop;
beforeEach(async () => {
  // Development has a setting Production does not, so Production -> Development gives one Low finding.
  shop = await makeShop();
});
afterEach(() => vi.restoreAllMocks());

const prodToDev = (body = scanned) =>
  shop.check({ sourceEnvId: shop.prod.id, targetEnvId: shop.dev.id, ...body });
const mark = (checkId, findingId, body = { expected: true }) =>
  request(app).put(`/api/checks/${checkId}/findings/${findingId}/expected`).send(body);

describe('marking a finding as expected (AC-74, D35)', () => {
  it('changes the verdict, the score and the result, and is saved', async () => {
    const check = await prodToDev();
    expect(check).toMatchObject({ verdict: 'passed_with_notes', score: 3 });

    const res = await mark(check.id, check.findings[0].id);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: check.id,
      verdict: 'safe',
      score: 0,
      results: { envDrift: { status: 'passed', count: 0, expected: 1 } },
    });
    expect(res.body.findings).toEqual([{ ...check.findings[0], expected: true }]);
    expect((await request(app).get(`/api/checks/${check.id}`)).body).toEqual(res.body);
  });

  it('is remembered by later checks, and can be undone', async () => {
    const first = await prodToDev();
    await mark(first.id, first.findings[0].id);

    const later = await prodToDev();
    expect(later.findings[0].expected).toBe(true);
    expect(later.verdict).toBe('safe');

    const undone = await mark(later.id, later.findings[0].id, { expected: false });
    expect(undone.body).toMatchObject({ verdict: 'passed_with_notes', score: 3 });
    expect((await prodToDev()).findings[0].expected).toBe(false);
  });

  it('doing it twice changes nothing more, and one undo is enough', async () => {
    const check = await prodToDev();
    await mark(check.id, check.findings[0].id);
    await mark(check.id, check.findings[0].id);
    const undone = await mark(check.id, check.findings[0].id, { expected: false });
    expect(undone.body.findings[0].expected).toBe(false);
  });

  it('applies to that finding only: the same setting in another target is still reported', async () => {
    const staging = await shop.putEnv('Staging', { API_KEY: false, DB_URL: false });
    const check = await prodToDev();
    await mark(check.id, check.findings[0].id);
    const other = await prodToDev({ ...scanned, targetEnvId: staging.id });
    expect(other.findings[0]).toMatchObject({ setting: 'DB_URL', expected: false });
  });

  it('an override saved at the same moment is not lost', async () => {
    const staging = await shop.putEnv('Staging', { API_KEY: false, EXTRA: false });
    const check = await shop.check({ sourceEnvId: shop.dev.id, targetEnvId: staging.id, ...scanned });
    const high = check.findings.find((finding) => finding.severity === 'high');
    const low = check.findings.find((finding) => finding.severity === 'low');
    const override = { findingId: high.id, owner: 'Asha', reason: 'Not ready', dueDate: todayIST() };
    // The mark has read the check and its debts. Just before it saves, the override goes through.
    const save = Check.findOneAndUpdate.bind(Check);
    vi.spyOn(Check, 'findOneAndUpdate').mockImplementationOnce(async (...args) => {
      await request(app).post(`/api/checks/${check.id}/overrides`).send(override).expect(201);
      return save(...args);
    });

    const res = await mark(check.id, low.id);

    expect(res.status).toBe(200);
    expect(res.body.verdict).toBe('passed_with_notes');
    const marks = Object.fromEntries(res.body.findings.map((finding) => [finding.severity, finding]));
    expect(marks.high.covered).toBe(true);
    expect(marks.low.expected).toBe(true);
  });

  it('is still incomplete when no code was scanned', async () => {
    const check = await prodToDev({});
    expect((await mark(check.id, check.findings[0].id)).body.verdict).toBe('incomplete');
  });

  it('works for a Medium secret, and the secret is not in the response', async () => {
    await shop.putEnv('Production', { DB_URL: false, API_KEY: false });
    const check = await shop.check({ files: [{ name: 'a.js', content: `const k = "${FAKE.random}";` }] });
    expect(check.findings).toMatchObject([{ severity: 'medium' }]);
    const res = await mark(check.id, check.findings[0].id);
    expect(res.body.verdict).toBe('safe');
    expect(res.text).not.toContain(FAKE.random);
  });
});

describe('what cannot be marked', () => {
  it('Critical and High are refused and keep blocking (rules 1 and 2)', async () => {
    const files = [{ name: 'a.js', content: `const k = "${FAKE.aws}";` }, googleFile('b.js')];
    const check = await shop.check({ files });
    expect(new Set(check.findings.map((f) => f.severity))).toEqual(new Set(['critical', 'high']));
    for (const finding of check.findings) {
      expectStandardError(await mark(check.id, finding.id), 400, 'findingId');
    }
    expect((await shop.check({ files })).verdict).toBe('blocked');
  });

  it('an older check returns 409', async () => {
    const older = await prodToDev();
    await prodToDev();
    expectStandardError(await mark(older.id, older.findings[0].id), 409, undefined);
  });

  it('an unfinished check returns 409 and stays blocked (D32)', async () => {
    const blocked = await shop.check(scanned);
    const override = { findingId: blocked.findings[0].id, owner: 'Asha', reason: 'Later', dueDate: todayIST() };
    expect((await shop.override(blocked.id, override)).status).toBe(201);
    await shop.putEnv('Production', { DB_URL: false, API_KEY: false, EXTRA: false });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Debt, 'updateOne').mockRejectedValueOnce(new Error('lost'));
    expect((await shop.postCheck(scanned)).status).toBe(500);

    const [latest] = (await request(app).get(`/api/projects/${shop.project.id}/checks`)).body;
    const extra = latest.findings.find((f) => f.setting === 'EXTRA');
    expectStandardError(await mark(latest.id, extra.id), 409, undefined);
    expect((await request(app).get(`/api/checks/${latest.id}`)).body.verdict).toBe('blocked');
  });

  it('bad and unknown ids, and bad bodies, are refused', async () => {
    const check = await prodToDev();
    const findingId = check.findings[0].id;
    expectStandardError(await mark('nope', findingId), 400, 'id');
    expectStandardError(await mark(UNKNOWN_ID, findingId), 404, 'id');
    expectStandardError(await mark(check.id, 'nope'), 400, 'findingId');
    expectStandardError(await mark(check.id, UNKNOWN_ID), 404, 'findingId');
    expectStandardError(await mark(check.id, findingId, {}), 400, 'expected');
    expectStandardError(await mark(check.id, findingId, { expected: 'yes' }), 400, 'expected');
    expectStandardError(await mark(check.id, findingId, { expected: true, severity: 'low' }), 400, undefined);
  });
});
