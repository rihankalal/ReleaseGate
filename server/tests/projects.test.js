import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { Project, makeNameKey } from '../src/models/Project.js';
import { Environment } from '../src/models/Environment.js';

const app = createApp();
const UNKNOWN_ID = '0123456789abcdef01234567';

/** AC-48: every error has { error: { message, field? } } and nothing else. */
function expectStandardError(res, status, field) {
  expect(res.status).toBe(status);
  expect(Object.keys(res.body)).toEqual(['error']);
  expect(typeof res.body.error.message).toBe('string');
  expect(res.body.error.message.length).toBeGreaterThan(0);
  expect(res.body.error.field).toBe(field);
  expect(JSON.stringify(res.body)).not.toMatch(/at .+\.js/); // no stack trace
}

const createProject = (name) => request(app).post('/api/projects').send({ name });

async function seedProjectWithSettings(settings) {
  return Project.create({ name: 'Shop App', nameKey: makeNameKey('Shop App'), settings });
}

describe('POST /api/projects', () => {
  it('AC-1: creates a project and returns 201 with id, name and empty settings', async () => {
    const res = await createProject('  Shop App  ');

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'Shop App', settings: [] });
    expect(res.body.id).toMatch(/^[0-9a-f]{24}$/);
    expect(res.body).not.toHaveProperty('nameKey');
    expect(res.body).not.toHaveProperty('_id');
  });

  it.each([
    ['missing', {}],
    ['empty', { name: '' }],
    ['whitespace only', { name: '   ' }],
    ['not a string', { name: 42 }],
    ['over 100 characters', { name: 'a'.repeat(101) }],
  ])('AC-2: a %s name returns 400 with field "name"', async (_label, body) => {
    const res = await request(app).post('/api/projects').send(body);
    expectStandardError(res, 400, 'name');
  });

  it('accepts a name of exactly 100 characters', async () => {
    const res = await createProject('a'.repeat(100));
    expect(res.status).toBe(201);
  });

  it('returns 400 with no field when the body is not an object', async () => {
    const res = await request(app).post('/api/projects').send(['Shop App']);
    expectStandardError(res, 400, undefined);
  });

  it.each(['Shop App', 'shop app', ' Shop  App ', 'SHOP APP'])(
    'AC-60: "%s" is a duplicate of "Shop App" and returns 409',
    async (duplicate) => {
      await createProject('Shop App').expect(201);
      const res = await createProject(duplicate);
      expectStandardError(res, 409, 'name');
      expect(await Project.countDocuments()).toBe(1);
    },
  );

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Content-Type', 'application/json')
      .send('{"name": ');
    expectStandardError(res, 400, undefined);
  });

  it('AC-50: a request over 1 MB returns 413', async () => {
    const res = await createProject('a'.repeat(1024 * 1024 + 10));
    expectStandardError(res, 413, undefined);
  });
});

describe('GET /api/projects', () => {
  it('AC-3: returns an empty list when there are no projects', async () => {
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('AC-3: lists projects, newest first', async () => {
    await createProject('First').expect(201);
    await createProject('Second').expect(201);

    const res = await request(app).get('/api/projects');

    expect(res.status).toBe(200);
    expect(res.body.map((p) => p.name)).toEqual(['Second', 'First']);
  });
});

describe('GET /api/projects/:id', () => {
  it('AC-4: returns the project, its settings and its environments (names and isBlank only)', async () => {
    const project = await seedProjectWithSettings([{ name: 'DB_URL', required: true }]);
    await Environment.create({
      projectId: project._id,
      name: 'Production',
      nameKey: makeNameKey('Production'),
      keys: [{ name: 'DB_URL', isBlank: true }],
    });

    const res = await request(app).get(`/api/projects/${project.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: project.id,
      name: 'Shop App',
      settings: [{ name: 'DB_URL', required: true }],
    });
    expect(res.body.environments).toHaveLength(1);
    expect(res.body.environments[0]).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      name: 'Production',
      keys: [{ name: 'DB_URL', isBlank: true }],
    });
  });

  it('AC-49: an invalid id returns 400', async () => {
    const res = await request(app).get('/api/projects/abc');
    expectStandardError(res, 400, 'id');
  });

  it('AC-49: a valid but unknown id returns 404', async () => {
    const res = await request(app).get(`/api/projects/${UNKNOWN_ID}`);
    expectStandardError(res, 404, 'id');
  });
});

describe('PUT /api/projects/:id/settings', () => {
  const putSettings = (id, body) => request(app).put(`/api/projects/${id}/settings`).send(body);

  it('AC-5: marks settings optional or required and leaves the rest unchanged', async () => {
    const project = await seedProjectWithSettings([
      { name: 'DB_URL', required: true },
      { name: 'LOG_LEVEL', required: true },
      { name: 'SENTRY_DSN', required: false },
    ]);

    const res = await putSettings(project.id, {
      settings: [
        { name: 'LOG_LEVEL', required: false },
        { name: 'SENTRY_DSN', required: true },
      ],
    });

    expect(res.status).toBe(200);
    expect(res.body.settings).toEqual([
      { name: 'DB_URL', required: true },
      { name: 'LOG_LEVEL', required: false },
      { name: 'SENTRY_DSN', required: true },
    ]);
    const saved = await Project.findById(project._id);
    expect(saved.toJSON().settings).toEqual(res.body.settings);
  });

  it('AC-5: an unknown setting name returns 400 and changes nothing', async () => {
    const project = await seedProjectWithSettings([{ name: 'DB_URL', required: true }]);

    const res = await putSettings(project.id, {
      settings: [
        { name: 'DB_URL', required: false },
        { name: 'NOPE', required: false },
      ],
    });

    expectStandardError(res, 400, 'settings');
    expect(res.body.error.message).toContain('NOPE');
    const saved = await Project.findById(project._id);
    expect(saved.toJSON().settings).toEqual([{ name: 'DB_URL', required: true }]);
  });

  it.each([
    ['no settings field', {}],
    ['settings not a list', { settings: 'DB_URL' }],
    ['an empty list', { settings: [] }],
    ['an item that is not an object', { settings: ['DB_URL'] }],
    ['a missing name', { settings: [{ required: true }] }],
    ['required not a boolean', { settings: [{ name: 'DB_URL', required: 'yes' }] }],
    ['an unknown field', { settings: [{ name: 'DB_URL', required: true, value: 'x' }] }],
    [
      'a repeated name',
      { settings: [{ name: 'DB_URL', required: true }, { name: 'DB_URL', required: false }] },
    ],
  ])('returns 400 for %s', async (_label, body) => {
    const project = await seedProjectWithSettings([{ name: 'DB_URL', required: true }]);
    const res = await putSettings(project.id, body);
    expectStandardError(res, 400, 'settings');
  });

  it('AC-49: an invalid id returns 400 and an unknown id returns 404', async () => {
    const body = { settings: [{ name: 'DB_URL', required: false }] };
    expectStandardError(await putSettings('abc', body), 400, 'id');
    expectStandardError(await putSettings(UNKNOWN_ID, body), 404, 'id');
  });
});

describe('unknown routes', () => {
  it.each([
    ['GET', '/api/nope'],
    ['DELETE', '/api/projects'],
    ['GET', '/not-api'],
  ])('AC-51: %s %s returns 404 in the standard format', async (method, path) => {
    const res = await request(app)[method.toLowerCase()](path);
    expectStandardError(res, 404, undefined);
  });
});
