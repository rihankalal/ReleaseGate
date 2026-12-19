// Free text is saved, so a secret typed into it must be refused (D38).
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { testApp } from './helpers.js';

const AWS = 'AKIA' + 'Q7RX2M9TK4LP8VWZ';
const URL_SECRET = `mongodb://admin:${'Tr1al-' + 'Demo'}@db.internal/app`;

let api;
let projectId;
let environments;

beforeEach(async () => {
  api = request(testApp());
  projectId = (await api.post('/api/projects').send({ name: 'Shop' }).expect(201)).body.id;
  await api.put(`/api/projects/${projectId}/environments/dev`).send({ keys: [{ name: 'DB_URL', isBlank: false }] });
  await api.put(`/api/projects/${projectId}/environments/prod`).send({ keys: [] });
  environments = (await api.get(`/api/projects/${projectId}`)).body.environments;
});

const refused = (response, secret) => {
  expect(response.status).toBe(400);
  expect(response.body.error.message).toMatch(/looks like a secret/i);
  expect(JSON.stringify(response.body)).not.toContain(secret);
};
const runCheck = (changes) =>
  api.post(`/api/projects/${projectId}/checks`).send({
    sourceEnvId: environments[0].id,
    targetEnvId: environments[1].id,
    files: [{ name: 'app.js', content: 'const a = 1;' }],
    removedFiles: [],
    ...changes,
  });

describe('a secret typed where text is saved', () => {
  it('is refused as a project name', async () => {
    refused(await api.post('/api/projects').send({ name: `Shop ${AWS}` }), AWS);
  });

  it('is refused as an environment name or a setting name', async () => {
    refused(await api.put(`/api/projects/${projectId}/environments/${AWS}`).send({ keys: [] }), AWS);
    refused(await api.put(`/api/projects/${projectId}/environments/dev`).send({ keys: [{ name: AWS, isBlank: false }] }), AWS);
    refused(await api.put(`/api/projects/${projectId}/settings`).send({ settings: [{ name: AWS, required: true }] }), AWS);
  });

  it('is refused as a file name, sent or deleted', async () => {
    refused(await runCheck({ files: [{ name: `${AWS}.js`, content: 'x' }] }), AWS);
    refused(await runCheck({ removedFiles: [`${AWS}.js`] }), AWS);
  });

  it.each(['owner', 'reason'])('is refused as an override %s', async (field) => {
    const check = (await runCheck({}).expect(201)).body;
    const finding = check.findings.find((item) => item.severity === 'high');
    const override = { findingId: finding.id, owner: 'Asha', reason: 'Later', dueDate: '2000-01-01' };
    refused(await api.post(`/api/checks/${check.id}/overrides`).send({ ...override, [field]: URL_SECRET }), 'Tr1al');
  });

  it('leaves ordinary text alone', async () => {
    await api.post('/api/projects').send({ name: 'Password reset service' }).expect(201);
  });
});
