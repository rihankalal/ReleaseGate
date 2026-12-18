import { describe, it, expect } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { Project, makeNameKey } from '../src/models/Project.js';
import { Environment } from '../src/models/Environment.js';

const app = createApp();
const UNKNOWN_ID = '0123456789abcdef01234567';
// A distinctive value that must never be stored or sent back.
const MARKER = 'marker-' + 'secret-value-' + '5a9c7e';

async function seedProject(settings = []) {
  const project = await Project.create({ name: 'Shop App', nameKey: makeNameKey('Shop App'), settings });
  return project.id;
}

const putEnv = (projectId, envName, body) =>
  request(app).put(`/api/projects/${projectId}/environments/${encodeURIComponent(envName)}`).send(body);

const settingsOf = async (projectId) => (await Project.findById(projectId)).toJSON().settings;

/** Every document in every collection, read with the MongoDB driver, not Mongoose. */
async function rawDatabaseDump() {
  const collections = await mongoose.connection.db.collections();
  const dumps = await Promise.all(
    collections.map(async (c) => ({ name: c.collectionName, docs: await c.find({}).toArray() })),
  );
  return dumps;
}

function expectStandardError(res, status, field) {
  expect(res.status).toBe(status);
  expect(Object.keys(res.body)).toEqual(['error']);
  expect(res.body.error.field).toBe(field);
}

describe('PUT /api/projects/:id/environments/:name: create and replace (AC-8)', () => {
  it('creates with 201, then replaces in place with 200 and the same id', async () => {
    const id = await seedProject();

    const first = await putEnv(id, 'Production', { keys: [{ name: 'DB_URL', isBlank: false }] });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      name: 'Production',
      keys: [{ name: 'DB_URL', isBlank: false }],
    });

    const second = await putEnv(id, 'Production', {
      keys: [
        { name: 'DB_URL', isBlank: true },
        { name: 'REDIS_URL', isBlank: false },
      ],
    });
    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    expect(second.body.keys).toEqual([
      { name: 'DB_URL', isBlank: true },
      { name: 'REDIS_URL', isBlank: false },
    ]);
    expect(await Environment.countDocuments()).toBe(1);
  });

  it('accepts an empty key list', async () => {
    const id = await seedProject();
    const res = await putEnv(id, 'Empty', { keys: [] });
    expect(res.status).toBe(201);
    expect(res.body.keys).toEqual([]);
  });

  it('shows the saved environment in GET /api/projects/:id', async () => {
    const id = await seedProject();
    await putEnv(id, 'Staging EU', { keys: [{ name: 'DB_URL', isBlank: true }] }).expect(201);

    const res = await request(app).get(`/api/projects/${id}`);

    expect(res.body.environments).toEqual([
      { id: expect.any(String), name: 'Staging EU', keys: [{ name: 'DB_URL', isBlank: true }] },
    ]);
  });
});

describe('environment names are case-insensitive (D30)', () => {
  it('a PUT in a different case replaces the same environment and keeps the latest typed name', async () => {
    const id = await seedProject();
    const first = await putEnv(id, 'Production', { keys: [{ name: 'A', isBlank: false }] });

    const second = await putEnv(id, ' production ', { keys: [{ name: 'A', isBlank: true }] });

    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    expect(second.body.name).toBe('production');
    expect(second.body).not.toHaveProperty('nameKey');
    expect(await Environment.countDocuments()).toBe(1);
  });

  it('two projects can each have "Production"', async () => {
    const one = await seedProject();
    const two = (await Project.create({ name: 'Other', nameKey: 'other' })).id;

    await putEnv(one, 'Production', { keys: [] }).expect(201);
    await putEnv(two, 'Production', { keys: [] }).expect(201);

    expect(await Environment.countDocuments()).toBe(2);
  });

  it('the database has the projectId + nameKey unique index and not the old projectId + name one', async () => {
    const indexes = await Environment.collection.indexes();
    const unique = indexes.filter((index) => index.unique).map((index) => index.key);
    expect(unique).toEqual([{ projectId: 1, nameKey: 1 }]);
  });
});

describe('new settings are added as required (AC-10, D5)', () => {
  it('adds names seen for the first time as required', async () => {
    const id = await seedProject();
    await putEnv(id, 'Development', {
      keys: [
        { name: 'DB_URL', isBlank: false },
        { name: 'LOG_LEVEL', isBlank: true },
      ],
    }).expect(201);

    expect(await settingsOf(id)).toEqual([
      { name: 'DB_URL', required: true },
      { name: 'LOG_LEVEL', required: true },
    ]);
  });

  it('keeps an optional setting optional and does not duplicate known settings', async () => {
    const id = await seedProject([
      { name: 'DB_URL', required: true },
      { name: 'SENTRY_DSN', required: false },
    ]);

    await putEnv(id, 'Production', {
      keys: [
        { name: 'SENTRY_DSN', isBlank: false },
        { name: 'DB_URL', isBlank: false },
        { name: 'NEW_ONE', isBlank: true },
      ],
    }).expect(201);
    await putEnv(id, 'Staging', { keys: [{ name: 'NEW_ONE', isBlank: false }] }).expect(201);

    expect(await settingsOf(id)).toEqual([
      { name: 'DB_URL', required: true },
      { name: 'SENTRY_DSN', required: false },
      { name: 'NEW_ONE', required: true },
    ]);
  });
});

describe('bad input', () => {
  it.each([
    ['too long', 'a'.repeat(51)],
    ['only spaces', '   '],
    ['a character that is not allowed', 'prod!'],
    ['a slash-like character', 'prod.eu'],
  ])('an environment name that is %s returns 400 "name"', async (_label, envName) => {
    const id = await seedProject();
    expectStandardError(await putEnv(id, envName, { keys: [] }), 400, 'name');
  });

  it.each([
    ['no body', undefined],
    ['no keys', {}],
    ['keys not a list', { keys: 'DB_URL' }],
    ['a key that is not an object', { keys: ['DB_URL'] }],
    ['a key with no name', { keys: [{ isBlank: true }] }],
    ['a bad key name', { keys: [{ name: '1BAD', isBlank: true }] }],
    ['isBlank not a boolean', { keys: [{ name: 'A', isBlank: 'no' }] }],
    ['a repeated key name', { keys: [{ name: 'A', isBlank: true }, { name: 'A', isBlank: false }] }],
    ['an extra top-level field', { keys: [], note: 'x' }],
  ])('%s returns 400 "keys"', async (_label, body) => {
    const id = await seedProject();
    expectStandardError(await putEnv(id, 'Production', body), 400, 'keys');
    expect(await Environment.countDocuments()).toBe(0);
  });

  it('an invalid project id returns 400 and an unknown one returns 404', async () => {
    expectStandardError(await putEnv('abc', 'Production', { keys: [] }), 400, 'id');
    expectStandardError(await putEnv(UNKNOWN_ID, 'Production', { keys: [] }), 404, 'id');
  });
});

describe('values never reach the database or come back in an error (AC-9)', () => {
  const sneaky = [
    ['a key with a value field', { keys: [{ name: 'DB_URL', isBlank: false, value: MARKER }] }],
    ['a top-level field holding a value', { keys: [{ name: 'DB_URL', isBlank: false }], values: { DB_URL: MARKER } }],
    ['isBlank holding a value', { keys: [{ name: 'DB_URL', isBlank: MARKER }] }],
    ['a key name equal to the value', { keys: [{ name: MARKER, isBlank: false }] }],
  ];

  it.each(sneaky)('%s returns 400 "keys", saves nothing and does not echo the value', async (_label, body) => {
    const id = await seedProject([{ name: 'DB_URL', required: true }]);

    const res = await putEnv(id, 'Production', body);

    expectStandardError(res, 400, 'keys');
    expect(res.text).not.toContain(MARKER);
    expect(await Environment.countDocuments()).toBe(0);
    expect(await settingsOf(id)).toEqual([{ name: 'DB_URL', required: true }]);
  });

  it('after every refused attempt and one valid save, the raw database holds no value', async () => {
    const id = await seedProject();
    for (const [, body] of sneaky) {
      await putEnv(id, 'Production', body).expect(400);
    }
    await putEnv(id, 'Production', {
      keys: [
        { name: 'DB_URL', isBlank: false },
        { name: 'API_KEY', isBlank: true },
      ],
    }).expect(201);

    const dump = await rawDatabaseDump();

    expect(JSON.stringify(dump)).not.toContain(MARKER);
    const environments = dump.find((c) => c.name === 'environments').docs;
    expect(environments).toHaveLength(1);
    for (const key of environments[0].keys) {
      expect(Object.keys(key).sort()).toEqual(['isBlank', 'name']);
    }
  });

  it('the model itself refuses to store a key with a value (strict: throw)', async () => {
    const id = await seedProject();
    await expect(
      Environment.create({
        projectId: id,
        name: 'Production',
        nameKey: 'production',
        keys: [{ name: 'DB_URL', isBlank: false, value: MARKER }],
      }),
    ).rejects.toThrow();
    expect(JSON.stringify(await rawDatabaseDump())).not.toContain(MARKER);
  });
});
