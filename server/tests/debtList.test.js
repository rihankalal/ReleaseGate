import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { app, cleanFile, expectStandardError, googleFile, makeShop } from './shop.js';

let shop;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-18T06:00:00Z') });
  shop = await makeShop();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('GET /api/projects/:id/debts (AC-46)', () => {
  it('returns an empty list when there is no debt', async () => {
    const res = await request(app).get(`/api/projects/${shop.project.id}/debts`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('lists open debt by due date, then closed debt with its date and reason', async () => {
    const password = 'const password = "' + 'hunter2-' + 'real-pass' + '";';
    const check = await shop.check({ files: [googleFile('a.js'), { name: 'b.js', content: password }] });
    const dueDates = {
      google_api_key: '2026-12-19',
      missing_or_blank: '2026-12-21',
      hardcoded_password: '2026-12-18',
    };
    for (const finding of check.findings) {
      const res = await shop.override(check.id, {
        findingId: finding.id,
        owner: 'Asha',
        reason: 'Later',
        dueDate: dueDates[finding.type],
      });
      expect(res.status).toBe(201);
    }
    await shop.check({ files: [cleanFile('a.js')] }); // closes the Google key debt
    vi.setSystemTime(new Date('2026-12-19T06:00:00Z'));

    const debts = await shop.debts();

    expect(debts.map((d) => [d.findingType, d.status, d.isOverdue])).toEqual([
      ['hardcoded_password', 'open', true],
      ['missing_or_blank', 'open', false],
      ['google_api_key', 'closed', false],
    ]);
    expect(debts[2]).toMatchObject({ closeReason: 'fixed', closedAt: '2026-12-18T06:00:00.000Z' });
    expect(debts[0]).not.toHaveProperty('closedAt');
  });

  it("does not list another project's debt; a bad id gives 400 and an unknown one 404", async () => {
    const check = await shop.check();
    const body = { findingId: check.findings[0].id, owner: 'A', reason: 'B', dueDate: '2026-12-18' };
    expect((await shop.override(check.id, body)).status).toBe(201);
    const other = (await request(app).post('/api/projects').send({ name: 'Other' })).body;
    expect((await request(app).get(`/api/projects/${other.id}/debts`)).body).toEqual([]);
    expectStandardError(await request(app).get('/api/projects/nope/debts'), 400, 'id');
    expectStandardError(await request(app).get('/api/projects/0123456789abcdef01234567/debts'), 404, 'id');
  });
});
