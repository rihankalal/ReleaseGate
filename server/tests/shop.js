import { expect } from 'vitest';
import request from 'supertest';
import { testApp } from './helpers.js';

export const app = testApp();

// Fake secrets, built by joining strings (SPEC), never written out in full.
export const FAKE = Object.freeze({
  aws: 'AKIA' + 'Q7RX2M9T' + 'K4LP8VWZ',
  google: 'AIza' + 'Sy' + 'D4f7Hj2Kl9'.repeat(3) + 'Qw3',
  random: 'kX9pQ2mZ' + '7vR4tL8w' + 'N3bY6cH1' + 'jF5gD0sA',
});

export const googleFile = (name) => ({ name, content: `const key = "${FAKE.google}";` });
export const cleanFile = (name) => ({ name, content: 'const key = process.env.KEY;' });

export function expectStandardError(res, status, field) {
  expect(res.status).toBe(status);
  expect(Object.keys(res.body)).toEqual(['error']);
  expect(typeof res.body.error.message).toBe('string');
  expect(res.body.error.field).toBe(field);
}

/**
 * "Shop App" with Development (DB_URL, API_KEY) and Production (API_KEY, plus DB_URL if asked).
 * Without DB_URL in Production, every Development -> Production check has one High finding.
 */
export async function makeShop({ dbUrlInProduction = false } = {}) {
  const project = (await request(app).post('/api/projects').send({ name: 'Shop App' })).body;

  // keys: { NAME: isBlank }
  const putEnv = async (name, keys) => {
    const body = { keys: Object.entries(keys).map(([key, isBlank]) => ({ name: key, isBlank })) };
    const res = await request(app).put(`/api/projects/${project.id}/environments/${name}`).send(body);
    expect([200, 201]).toContain(res.status);
    return res.body;
  };
  const dev = await putEnv('Development', { DB_URL: false, API_KEY: false });
  const prod = await putEnv(
    'Production',
    dbUrlInProduction ? { DB_URL: false, API_KEY: false } : { API_KEY: false },
  );

  /** Development -> Production unless the body says otherwise. */
  const postCheck = (body = {}) =>
    request(app)
      .post(`/api/projects/${project.id}/checks`)
      .send({ sourceEnvId: dev.id, targetEnvId: prod.id, ...body });

  return {
    project,
    dev,
    prod,
    putEnv,
    postCheck,
    check: async (body) => {
      const res = await postCheck(body);
      expect(res.status).toBe(201);
      return res.body;
    },
    setRequired: async (name, required) => {
      const res = await request(app)
        .put(`/api/projects/${project.id}/settings`)
        .send({ settings: [{ name, required }] });
      expect(res.status).toBe(200);
    },
    override: (checkId, body) => request(app).post(`/api/checks/${checkId}/overrides`).send(body),
    debts: async () => (await request(app).get(`/api/projects/${project.id}/debts`)).body,
  };
}
