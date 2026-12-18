import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { app, cleanFile, expectStandardError, googleFile, makeShop } from './shop.js';
import { Check } from '../src/models/Check.js';
import { Debt } from '../src/models/Debt.js';
import { todayIST } from '../src/services/clock.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const START = new Date('2026-12-18T06:00:00Z');

let shop;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: START }); // only Date (D24)
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const scanned = { files: [cleanFile('clean.js')] }; // with no code a check is incomplete (D34)
const setDaysLater = (days) => vi.setSystemTime(new Date(START.getTime() + days * DAY_MS));

async function overrideFirst(check, dueDate = '2026-12-21') {
  const res = await shop.override(check.id, {
    findingId: check.findings[0].id,
    owner: 'Asha',
    reason: 'Later',
    dueDate,
  });
  expect(res.status).toBe(201);
  return res.body.debt;
}

async function onlyDebt() {
  const debts = await Debt.find().lean();
  expect(debts).toHaveLength(1);
  return debts[0];
}
const expectOpen = async () => expect((await onlyDebt()).status).toBe('open');
async function expectClosed(closeReason) {
  const debt = await onlyDebt();
  expect(debt).toMatchObject({ status: 'closed', closeReason });
  expect(debt.closedAt).toBeInstanceOf(Date);
}

describe('secret debt', () => {
  beforeEach(async () => {
    shop = await makeShop({ dbUrlInProduction: true });
  });
  const makeDebtIn = async (...names) => overrideFirst(await shop.check({ files: names.map(googleFile) }));

  it('AC-38: still there, so still open and covered', async () => {
    await makeDebtIn('a.js');
    expect((await shop.check({ files: [googleFile('a.js')] })).verdict).toBe('passed_with_notes');
    await expectOpen();
  });

  it('AC-39: closes as fixed when every file is submitted and clean', async () => {
    await makeDebtIn('a.js', 'b.js');
    const check = await shop.check({ files: [cleanFile('a.js'), cleanFile('b.js')] });
    expect(check).toMatchObject({ verdict: 'safe', blockingReasons: [] });
    await expectClosed('fixed');
  });

  it('AC-40: stays open when its file is left out, or no files are sent', async () => {
    await makeDebtIn('a.js');
    expect((await shop.check({ files: [cleanFile('other.js')] })).verdict).toBe('passed_with_notes');
    expect((await shop.check()).verdict).toBe('incomplete');
    await expectOpen();
  });

  it('AC-68: stays open when only one of its two files is submitted', async () => {
    const debt = await makeDebtIn('a.js', 'b.js');
    expect(debt.location.files.map((f) => f.file)).toEqual(['a.js', 'b.js']);
    await shop.check({ files: [cleanFile('a.js')] });
    await expectOpen();
  });

  it('AC-41: closes as file_removed when a file was removed and the rest are clean', async () => {
    await makeDebtIn('a.js', 'b.js');
    const check = await shop.check({ files: [cleanFile('a.js')], removedFiles: ['b.js'] });
    expect(check.verdict).toBe('safe');
    await expectClosed('file_removed');
  });

  it('a removed file does not close the debt if the secret is in a submitted file', async () => {
    await makeDebtIn('a.js');
    await shop.check({ files: [googleFile('new.js')], removedFiles: ['a.js'] });
    await expectOpen();
  });

  it('AC-61, AC-62: refused removedFiles requests close nothing', async () => {
    await makeDebtIn('a.js');
    expectStandardError(await shop.postCheck({ removedFiles: ['a.js'] }), 400, 'removedFiles');
    const both = await shop.postCheck({ files: [cleanFile('a.js')], removedFiles: ['a.js'] });
    expectStandardError(both, 400, 'removedFiles');
    await expectOpen();
  });

  it('D33: a secret that moved keeps its debt until the new file is covered too', async () => {
    await makeDebtIn('a.js');
    await shop.check({ files: [cleanFile('a.js'), googleFile('b.js')] });
    expect((await onlyDebt()).location.files).toEqual([
      { file: 'a.js', line: 1 },
      { file: 'b.js', line: 1 },
    ]);

    await shop.check({ files: [cleanFile('a.js')] });
    await expectOpen();

    await shop.check({ files: [cleanFile('a.js'), cleanFile('b.js')] });
    await expectClosed('fixed');
  });

  it('a debt that gained a file while the check ran is not closed, and still counts', async () => {
    await makeDebtIn('a.js');
    const create = Check.create.bind(Check);
    // Another check finds the secret in b.js after this one has read the debts.
    vi.spyOn(Check, 'create').mockImplementationOnce(async (doc) => {
      await Debt.collection.updateOne({}, { $push: { 'location.files': { file: 'b.js', line: 1 } } });
      return create(doc);
    });
    expect((await shop.check({ files: [cleanFile('a.js')] })).verdict).toBe('passed_with_notes');
    await expectOpen();
  });

  it('AC-45: a fixed problem that returns is new, and can be overridden again', async () => {
    await makeDebtIn('a.js');
    await shop.check({ files: [cleanFile('a.js')] });
    setDaysLater(5);
    const back = await shop.check({ files: [googleFile('a.js')] });
    expect(back.verdict).toBe('blocked');
    await overrideFirst(back, '2026-12-26');
    expect((await Debt.find().lean()).map((d) => d.status).sort()).toEqual(['closed', 'open']);
  });
});

describe('env debt', () => {
  beforeEach(async () => {
    shop = await makeShop();
    await overrideFirst(await shop.check());
  });

  it('AC-42: stays open when blank or for another target; closes when filled in its own target', async () => {
    await shop.putEnv('Production', { API_KEY: false, DB_URL: true });
    await shop.check();
    await expectOpen();

    await shop.putEnv('Production', { API_KEY: false, DB_URL: false });
    const staging = await shop.putEnv('Staging', { API_KEY: false, DB_URL: false });
    await shop.check({ targetEnvId: staging.id });
    await expectOpen();

    expect((await shop.check(scanned)).verdict).toBe('safe');
    await expectClosed('fixed');
  });

  it('AC-65, AC-67: optional alone, or still in an environment (even blank), keeps the debt open', async () => {
    await shop.setRequired('DB_URL', false);
    await shop.check();
    await expectOpen();
    await shop.putEnv('Development', { API_KEY: false, DB_URL: true });
    await shop.check();
    await expectOpen();
  });

  it('AC-66: optional and in no environment closes as setting_removed, for the same target only', async () => {
    await shop.setRequired('DB_URL', false);
    await shop.putEnv('Development', { API_KEY: false });
    const staging = await shop.putEnv('Staging', { API_KEY: false });
    await shop.check({ targetEnvId: staging.id });
    await expectOpen();
    expect((await shop.check(scanned)).verdict).toBe('safe');
    await expectClosed('setting_removed');
  });

  it('removed from every environment but still required keeps the debt open', async () => {
    await shop.putEnv('Development', { API_KEY: false });
    await shop.check();
    await expectOpen();
  });
});

describe('overdue debt (rule 3)', () => {
  beforeEach(async () => {
    shop = await makeShop();
    await overrideFirst(await shop.check());
  });

  it('AC-43: blocks every new release once the due date has ended, even a clean one', async () => {
    setDaysLater(3); // 21 December, the due date itself
    expect((await shop.check(scanned)).verdict).toBe('passed_with_notes');
    setDaysLater(4);
    const staging = await shop.putEnv('Staging', { API_KEY: false, DB_URL: false });
    const clean = await shop.check({ targetEnvId: staging.id });
    expect(clean.findings).toEqual([]);
    expect(clean).toMatchObject({
      verdict: 'blocked_by_debt',
      blockingReasons: ['Overdue debt: DB_URL (due 2026-12-21)'],
    });
  });

  it('AC-44: a check that fixes it closes it first and is not blocked', async () => {
    setDaysLater(10);
    await shop.putEnv('Production', { API_KEY: false, DB_URL: false });
    expect(await shop.check(scanned)).toMatchObject({ verdict: 'safe', blockingReasons: [] });
    await expectClosed('fixed');
  });
});

describe('a failure between writes blocks (D32)', () => {
  beforeEach(async () => {
    shop = await makeShop();
    await overrideFirst(await shop.check());
    await shop.putEnv('Production', { API_KEY: false, DB_URL: false });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  const latest = async () => (await request(app).get(`/api/projects/${shop.project.id}/checks`)).body[0];

  it('an unfinished check cannot be overridden into a release', async () => {
    await shop.putEnv('Production', { DB_URL: false }); // fixes DB_URL, but API_KEY is now missing
    vi.spyOn(Debt, 'updateOne').mockRejectedValueOnce(new Error('lost'));
    expect((await shop.postCheck()).status).toBe(500);
    const unfinished = await latest();
    const res = await shop.override(unfinished.id, {
      findingId: unfinished.findings.find((f) => f.setting === 'API_KEY').id,
      owner: 'Asha',
      reason: 'Later',
      dueDate: todayIST(),
    });
    expectStandardError(res, 409, undefined);
    expect((await latest()).verdict).toBe('blocked');
    expect(await Debt.countDocuments()).toBe(1);
  });

  it.each([
    ['closing the debt', Debt, 'updateOne', 'open'],
    ['saving the final verdict', Check, 'findByIdAndUpdate', 'closed'],
  ])('failing while %s leaves the check blocked; running it again recovers', async (_, model, method, status) => {
    vi.spyOn(model, method).mockRejectedValueOnce(new Error('lost'));

    expect((await shop.postCheck()).status).toBe(500);

    expect(await latest()).toMatchObject({
      verdict: 'blocked',
      blockingReasons: ['Check did not finish. Run it again.'],
    });
    expect((await onlyDebt()).status).toBe(status);
    expect((await shop.check(scanned)).verdict).toBe('safe');
    await expectClosed('fixed');
  });
});
