import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { testApp } from './helpers.js';

const app = testApp();
const UNKNOWN_ID = '0123456789abcdef01234567';

async function seedProject(name) {
  const project = (await request(app).post('/api/projects').send({ name })).body;
  const put = (envName, keys) =>
    request(app).put(`/api/projects/${project.id}/environments/${envName}`).send({ keys });
  const dev = (await put('Development', [{ name: 'DB_URL', isBlank: false }])).body;
  const prod = (await put('Production', [])).body;
  const runCheck = (files = []) =>
    request(app)
      .post(`/api/projects/${project.id}/checks`)
      .send({ sourceEnvId: dev.id, targetEnvId: prod.id, files });
  return { project, runCheck };
}

function expectStandardError(res, status, field) {
  expect(res.status).toBe(status);
  expect(Object.keys(res.body)).toEqual(['error']);
  expect(res.body.error.field).toBe(field);
}

let shop;
beforeEach(async () => {
  shop = await seedProject('Shop App');
});

describe('GET /api/projects/:id/checks (AC-29)', () => {
  it('returns an empty list when there are no checks', async () => {
    const res = await request(app).get(`/api/projects/${shop.project.id}/checks`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('returns the project checks newest first, without other projects checks', async () => {
    const first = (await shop.runCheck([{ name: 'one.js', content: 'x' }])).body;
    const second = (await shop.runCheck([{ name: 'two.js', content: 'x' }])).body;
    const third = (await shop.runCheck([{ name: 'three.js', content: 'x' }])).body;
    const other = await seedProject('Other');
    await other.runCheck();

    const res = await request(app).get(`/api/projects/${shop.project.id}/checks`);

    expect(res.status).toBe(200);
    expect(res.body.map((check) => check.id)).toEqual([third.id, second.id, first.id]);
    expect(res.body[0]).toEqual(third);
  });

  it('AC-49: an invalid project id returns 400 and an unknown one returns 404', async () => {
    expectStandardError(await request(app).get('/api/projects/abc/checks'), 400, 'id');
    expectStandardError(await request(app).get(`/api/projects/${UNKNOWN_ID}/checks`), 404, 'id');
  });
});

describe('GET /api/checks/:id (D9)', () => {
  it('returns the same check the POST returned', async () => {
    const created = (await shop.runCheck([{ name: 'a.js', content: 'const a = 1;' }])).body;

    const res = await request(app).get(`/api/checks/${created.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(created);
  });

  it('AC-49: an invalid id returns 400 and an unknown id returns 404', async () => {
    expectStandardError(await request(app).get('/api/checks/abc'), 400, 'id');
    expectStandardError(await request(app).get(`/api/checks/${UNKNOWN_ID}`), 404, 'id');
  });
});
