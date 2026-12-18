import { it, expect } from 'vitest';
import request from 'supertest';
import { app, makeShop } from './shop.js';
import { TEST_FINGERPRINT_KEY } from './helpers.js';
import { seedDemo } from '../src/seed/demo.js';
import { todayIST } from '../src/services/clock.js';
import { addDays } from '../src/services/debtRules.js';

const seed = () => seedDemo({ fingerprintKey: TEST_FINGERPRINT_KEY, today: todayIST() });
const get = async (path) => (await request(app).get(`/api/projects/${path}`)).body;

it('AC-47: two runs leave one demo project, and other projects untouched', async () => {
  const shop = await makeShop();
  await shop.check();
  const first = await seed();
  const second = await seed();

  expect(second.projectId).toBe(first.projectId);
  const projects = (await request(app).get('/api/projects')).body;
  expect(projects.map((p) => p.name).sort()).toEqual(['Demo project', 'Shop App']);
  expect((await get(first.projectId)).environments).toHaveLength(2);
  expect(await get(`${first.projectId}/checks`)).toHaveLength(2);
  expect(await get(`${first.projectId}/debts`)).toHaveLength(1);
  expect((await get(shop.project.id)).environments).toHaveLength(2);
  expect(await get(`${shop.project.id}/checks`)).toHaveLength(1);
});

it('AC-43 with seeded data: a debt overdue by two days blocks a check through the API', async () => {
  const { projectId } = await seed();
  const due = addDays(todayIST(), -2);
  const debts = await get(`${projectId}/debts`);
  expect(debts).toHaveLength(1);
  expect(debts[0]).toMatchObject({ status: 'open', isOverdue: true, dueDate: due });

  const { environments } = await get(projectId);
  const idOf = (name) => environments.find((env) => env.name === name).id;
  const res = await request(app)
    .post(`/api/projects/${projectId}/checks`)
    .send({ sourceEnvId: idOf('Development'), targetEnvId: idOf('Production') });

  // The finding is covered, so its fingerprint matches and only the overdue debt blocks.
  expect(res.body.findings).toMatchObject([{ setting: 'DB_URL', covered: true }]);
  expect(res.body.verdict).toBe('blocked_by_debt');
  expect(res.body.blockingReasons).toEqual([`Overdue debt: DB_URL (due ${due})`]);
});

it('the latest demo check is blocked and has a High finding left to override', async () => {
  const { projectId } = await seed();
  const [latest, older] = await get(`${projectId}/checks`);
  expect(latest.verdict).toBe('blocked');
  expect(latest.findings.filter((f) => f.severity === 'high' && !f.covered)).toHaveLength(1);
  expect(older.verdict).toBe('passed_with_notes');
  expect((await get(`${projectId}/debts`))[0].checkId).toBe(older.id);
});
