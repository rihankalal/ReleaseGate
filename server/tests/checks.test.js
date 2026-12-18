import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { testApp } from './helpers.js';
import { Check } from '../src/models/Check.js';
import { Debt } from '../src/models/Debt.js';
import { todayIST } from '../src/services/clock.js';

const app = testApp();
const UNKNOWN_ID = '0123456789abcdef01234567';

// Fake secrets, built by joining strings (SPEC), never written out in full.
const FAKE = Object.freeze({
  aws: 'AKIA' + 'Q7RX2M9T' + 'K4LP8VWZ',
  privateKey: ['-----BEGIN ' + 'RSA PRIVATE KEY-----', 'MIIEow' + 'IBAAKCAQEA7f3kQ9xY2bZ', '-----END ' + 'RSA PRIVATE KEY-----'].join('\n'),
  privateKeyBody: 'MIIEow' + 'IBAAKCAQEA7f3kQ9xY2bZ',
  github: 'ghp_' + 'A1b2C3d4'.repeat(4) + 'E5f6',
  stripe: 'sk_' + 'live_' + 'Z9y8X7w6'.repeat(3),
  google: 'AIza' + 'Sy' + 'D4f7Hj2Kl9'.repeat(3) + 'Qw3',
  password: 'hunter2-' + 'real-pass',
  random: 'kX9pQ2mZ' + '7vR4tL8w' + 'N3bY6cH1' + 'jF5gD0sA',
});
const CODE_MARKER = 'computeTotals' + '_7c1e9b';

/** Every document in every collection, read with the MongoDB driver, not Mongoose. */
async function rawDatabaseText() {
  const collections = await mongoose.connection.db.collections();
  const docs = await Promise.all(collections.map((c) => c.find({}).toArray()));
  return JSON.stringify(docs);
}

function expectStandardError(res, status, field) {
  expect(res.status).toBe(status);
  expect(Object.keys(res.body)).toEqual(['error']);
  expect(res.body.error.field).toBe(field);
}

/** A project with Development (DB_URL, API_KEY filled) and Production (API_KEY filled). */
async function seedShop() {
  const project = (await request(app).post('/api/projects').send({ name: 'Shop App' })).body;
  const put = (name, keys) =>
    request(app).put(`/api/projects/${project.id}/environments/${name}`).send({ keys });
  const dev = (
    await put('Development', [
      { name: 'DB_URL', isBlank: false },
      { name: 'API_KEY', isBlank: false },
    ])
  ).body;
  const prod = (await put('Production', [{ name: 'API_KEY', isBlank: false }])).body;
  return { project, dev, prod, put };
}

const CLEAN = [{ name: 'clean.js', content: 'const a = 1;' }];

let shop;
const runCheck = (body, projectId = shop.project.id) =>
  request(app).post(`/api/projects/${projectId}/checks`).send(body);
const devToProd = (extra = {}) => ({ sourceEnvId: shop.dev.id, targetEnvId: shop.prod.id, ...extra });

beforeEach(async () => {
  shop = await seedShop();
});

async function fillDbUrlInProduction() {
  await shop.put('Production', [
    { name: 'API_KEY', isBlank: false },
    { name: 'DB_URL', isBlank: false },
  ]);
}

describe('POST /api/projects/:id/checks: env drift (AC-25)', () => {
  it('a required setting missing from the target blocks the release', async () => {
    const res = await runCheck(devToProd());

    expect(res.status).toBe(201);
    expect(res.body.verdict).toBe('blocked');
    expect(res.body.blockingReasons).toEqual(['DB_URL is missing or blank in the target']);
    expect(res.body.findings).toEqual([
      expect.objectContaining({ kind: 'env', type: 'missing_or_blank', severity: 'high', setting: 'DB_URL', covered: false }),
    ]);
    expect(res.body.score).toBe(25);
  });

  it('a required setting blank in the target blocks the release', async () => {
    await shop.put('Production', [
      { name: 'API_KEY', isBlank: false },
      { name: 'DB_URL', isBlank: true },
    ]);
    const res = await runCheck(devToProd());
    expect(res.body.verdict).toBe('blocked');
    expect(res.body.blockingReasons).toEqual(['DB_URL is missing or blank in the target']);
  });
});

describe('POST /api/projects/:id/checks: what is saved (AC-28)', () => {
  it('saves files checked, files removed, findings with fix and covered, score, verdict and reasons', async () => {
    const res = await runCheck(
      devToProd({
        files: [
          { name: 'src/app.js', content: `const key = "${FAKE.aws}";` },
          { name: 'src/util.js', content: 'export const add = (a, b) => a + b;' },
        ],
        removedFiles: ['src/old.js'],
      }),
    );

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      projectId: shop.project.id,
      sourceEnvId: shop.dev.id,
      targetEnvId: shop.prod.id,
      filesChecked: ['src/app.js', 'src/util.js'],
      filesRemoved: ['src/old.js'],
      score: 65,
      verdict: 'blocked',
      blockingReasons: ['AWS access key ID in src/app.js line 1', 'DB_URL is missing or blank in the target'],
    });
    for (const finding of res.body.findings) {
      expect(finding.id).toMatch(/^[0-9a-f]{24}$/);
      expect(typeof finding.fix).toBe('string');
      expect(finding.covered).toBe(false);
    }
    const saved = await Check.findById(res.body.id);
    expect(JSON.parse(JSON.stringify(saved.toJSON()))).toEqual(res.body);
  });

  it('AC-27: a clean release with no debt is safe with score 0', async () => {
    await fillDbUrlInProduction();
    const res = await runCheck(devToProd({ files: [{ name: 'a.js', content: 'const a = 1;' }] }));
    expect(res.body).toMatchObject({ verdict: 'safe', score: 0, findings: [], blockingReasons: [] });
  });
});

describe('the results of the three checks (AC-72, AC-73)', () => {
  it('no code uploaded: the secret scan is skipped, so a clean comparison is incomplete, not safe', async () => {
    await fillDbUrlInProduction();
    const res = await runCheck(devToProd());
    expect(res.body).toMatchObject({
      verdict: 'incomplete',
      score: 0,
      results: {
        secretScan: { status: 'skipped', count: 0 },
        envDrift: { status: 'passed', count: 0 },
        releaseDebt: { status: 'passed', open: 0, overdue: 0 },
      },
    });
  });

  it('a Low finding gives passed_with_notes when code was scanned', async () => {
    const res = await runCheck({ sourceEnvId: shop.prod.id, targetEnvId: shop.dev.id, files: CLEAN });
    expect(res.body.findings).toMatchObject([{ type: 'extra_in_target', severity: 'low' }]);
    expect(res.body.verdict).toBe('passed_with_notes');
    expect(res.body.results.envDrift).toEqual({ status: 'notes', count: 1, expected: 0 });
  });
});

describe('POST /api/projects/:id/checks: open debt (read only in item 4)', () => {
  async function seedDebtFor(finding, extra = {}) {
    const location = finding.kind === 'env'
      ? { targetEnvId: shop.prod.id, setting: finding.setting }
      : { files: [{ file: finding.file, line: finding.line }] };
    return Debt.create({
      projectId: shop.project.id,
      checkId: new mongoose.Types.ObjectId(),
      findingType: finding.type,
      fingerprint: finding.fingerprint,
      location,
      severity: finding.severity,
      owner: 'Asha',
      reason: 'Waiting for the database',
      dueDate: todayIST(),
      ...extra,
    });
  }

  it('AC-38: an open debt covers a matching High finding, giving passed_with_notes', async () => {
    const first = await runCheck(devToProd());
    await seedDebtFor(first.body.findings[0]);

    const res = await runCheck(devToProd({ files: CLEAN }));

    expect(res.body.findings[0]).toMatchObject({ setting: 'DB_URL', covered: true });
    expect(res.body.verdict).toBe('passed_with_notes');
    expect(res.body.blockingReasons).toEqual([]);
    expect(res.body.score).toBe(25); // covered findings still count
  });

  it('a Critical finding is never covered, even by a matching open debt', async () => {
    await fillDbUrlInProduction();
    const files = [{ name: 'app.js', content: `const key = "${FAKE.aws}";` }];
    const first = await runCheck(devToProd({ files }));
    const critical = first.body.findings[0];
    expect(critical.severity).toBe('critical');
    await seedDebtFor(critical);

    const res = await runCheck(devToProd({ files }));

    expect(res.body.findings[0]).toMatchObject({ type: 'aws_access_key_id', covered: false });
    expect(res.body.verdict).toBe('blocked');
    expect(res.body.blockingReasons).toEqual(['AWS access key ID in app.js line 1']);
  });

  it('AC-43: overdue open debt blocks a release with no new problems', async () => {
    await fillDbUrlInProduction();
    await Debt.create({
      projectId: shop.project.id,
      checkId: new mongoose.Types.ObjectId(),
      findingType: 'missing_or_blank',
      fingerprint: 'old:debt:missing_or_blank:OLD_FLAG',
      location: { targetEnvId: shop.prod.id, setting: 'OLD_FLAG' },
      severity: 'high',
      owner: 'Ravi',
      reason: 'Later',
      dueDate: '2000-01-01',
    });

    const res = await runCheck(devToProd());

    expect(res.body.findings).toEqual([]);
    expect(res.body.verdict).toBe('blocked_by_debt');
    expect(res.body.blockingReasons).toEqual(['Overdue debt: OLD_FLAG (due 2000-01-01)']);
  });

  it('debt due today (IST) is not overdue', async () => {
    const first = await runCheck(devToProd());
    await seedDebtFor(first.body.findings[0], { dueDate: todayIST() });
    expect((await runCheck(devToProd({ files: CLEAN }))).body.verdict).toBe('passed_with_notes');
  });

  it('closed debt does not count', async () => {
    await fillDbUrlInProduction();
    const first = await runCheck(devToProd({ files: CLEAN }));
    expect(first.body.verdict).toBe('safe');
    await Debt.create({
      projectId: shop.project.id,
      checkId: new mongoose.Types.ObjectId(),
      findingType: 'missing_or_blank',
      fingerprint: 'x',
      location: { targetEnvId: shop.prod.id, setting: 'X' },
      severity: 'high',
      owner: 'Ravi',
      reason: 'Done',
      dueDate: '2000-01-01',
      status: 'closed',
      closeReason: 'fixed',
      closedAt: new Date(),
    });
    expect((await runCheck(devToProd({ files: CLEAN }))).body.verdict).toBe('safe');
  });
});

describe('POST /api/projects/:id/checks: source and target (AC-63, D15, D30)', () => {
  it.each([
    ['no source', { targetEnvId: 'T' }, 'sourceEnvId'],
    ['no target', { sourceEnvId: 'S' }, 'targetEnvId'],
  ])('%s returns 400', async (_label, partial, field) => {
    const body = {};
    if (partial.sourceEnvId) body.sourceEnvId = shop.dev.id;
    if (partial.targetEnvId) body.targetEnvId = shop.prod.id;
    expectStandardError(await runCheck(body), 400, field);
  });

  it('the same environment as source and target returns 400', async () => {
    expectStandardError(await runCheck({ sourceEnvId: shop.prod.id, targetEnvId: shop.prod.id }), 400, 'targetEnvId');
  });

  it('"production" is the same environment as "Production", so it cannot be both source and target', async () => {
    const lower = (await shop.put('production', [{ name: 'API_KEY', isBlank: false }])).body;
    expect(lower.id).toBe(shop.prod.id);
    expectStandardError(await runCheck({ sourceEnvId: shop.prod.id, targetEnvId: lower.id }), 400, 'targetEnvId');
  });

  it('the same id in different letter case is still the same environment', async () => {
    const res = await runCheck({ sourceEnvId: shop.prod.id, targetEnvId: shop.prod.id.toUpperCase() });
    expectStandardError(res, 400, 'targetEnvId');
  });

  it('an environment from another project returns 404', async () => {
    const other = (await request(app).post('/api/projects').send({ name: 'Other' })).body;
    const otherEnv = (
      await request(app).put(`/api/projects/${other.id}/environments/Production`).send({ keys: [] })
    ).body;
    expectStandardError(await runCheck({ sourceEnvId: shop.dev.id, targetEnvId: otherEnv.id }), 404, 'targetEnvId');
  });

  it('an invalid environment id returns 400 and an unknown one returns 404', async () => {
    expectStandardError(await runCheck({ sourceEnvId: 'abc', targetEnvId: shop.prod.id }), 400, 'sourceEnvId');
    expectStandardError(await runCheck({ sourceEnvId: UNKNOWN_ID, targetEnvId: shop.prod.id }), 404, 'sourceEnvId');
  });

  it('an invalid project id returns 400 and an unknown project returns 404', async () => {
    expectStandardError(await runCheck(devToProd(), 'abc'), 400, 'id');
    expectStandardError(await runCheck(devToProd(), UNKNOWN_ID), 404, 'id');
  });

  it('an extra top-level field returns 400', async () => {
    expectStandardError(await runCheck(devToProd({ code: 'x' })), 400, undefined);
  });
});

describe('POST /api/projects/:id/checks: limits, "20 files, 200 KB each, 1 MB total per check" (AC-50, D10)', () => {
  const file = (name, content = 'const a = 1;') => ({ name, content });
  const many = (count) => Array.from({ length: count }, (_, i) => file(`f${i}.js`));

  it('21 files return 400 "files"; 20 are accepted', async () => {
    expectStandardError(await runCheck(devToProd({ files: many(21) })), 400, 'files');
    expect((await runCheck(devToProd({ files: many(20) }))).status).toBe(201);
  });

  it('a file of 200 KB + 1 byte returns 400 "files"; exactly 200 KB is accepted', async () => {
    const limit = 200 * 1024;
    expectStandardError(await runCheck(devToProd({ files: [file('big.js', 'a'.repeat(limit + 1))] })), 400, 'files');
    expect((await runCheck(devToProd({ files: [file('ok.js', 'a'.repeat(limit))] }))).status).toBe(201);
  });

  it('the 200 KB limit counts bytes, not characters', async () => {
    const content = 'é'.repeat(102401); // 2 bytes each: 204802 bytes
    expectStandardError(await runCheck(devToProd({ files: [file('accents.js', content)] })), 400, 'files');
  });

  it('several files each under 200 KB but over 1 MB together return 413 and save nothing', async () => {
    const files = Array.from({ length: 6 }, (_, i) => file(`part${i}.js`, 'a'.repeat(190 * 1024)));
    const res = await runCheck(devToProd({ files }));
    expectStandardError(res, 413, undefined);
    expect(await Check.countDocuments()).toBe(0);
  });

  it.each([
    ['a repeated file name', { files: [file('a.js'), file('a.js')] }],
    ['an extra field on a file', { files: [{ name: 'a.js', content: 'x', path: '/tmp' }] }],
    ['a file with no name', { files: [{ content: 'x' }] }],
    ['a file name over 200 characters', { files: [file('a'.repeat(201))] }],
    ['content that is not text', { files: [{ name: 'a.js', content: 42 }] }],
    ['files not a list', { files: 'a.js' }],
  ])('%s returns 400 "files"', async (_label, extra) => {
    expectStandardError(await runCheck(devToProd(extra)), 400, 'files');
  });
});

describe('POST /api/projects/:id/checks: removedFiles (D14)', () => {
  it('AC-61: removedFiles with no submitted file returns 400 and saves nothing', async () => {
    expectStandardError(await runCheck(devToProd({ removedFiles: ['old.js'] })), 400, 'removedFiles');
    expect(await Check.countDocuments()).toBe(0);
  });

  it('AC-62: a file both submitted and removed returns 400 and saves nothing', async () => {
    const res = await runCheck(devToProd({ files: [{ name: 'a.js', content: 'x' }], removedFiles: ['a.js'] }));
    expectStandardError(res, 400, 'removedFiles');
    expect(await Check.countDocuments()).toBe(0);
  });

  it('a repeated removed file name returns 400', async () => {
    const res = await runCheck(devToProd({ files: [{ name: 'a.js', content: 'x' }], removedFiles: ['b.js', 'b.js'] }));
    expectStandardError(res, 400, 'removedFiles');
  });
});

describe('no full secret or code reaches the response or the database (AC-18 API half, AC-28)', () => {
  const secrets = [FAKE.aws, FAKE.privateKeyBody, FAKE.github, FAKE.stripe, FAKE.google, FAKE.password, FAKE.random];
  const filesWithSecrets = () => [
    {
      name: 'src/config.js',
      content: [
        `const aws = "${FAKE.aws}";`,
        `const gh = '${FAKE.github}';`,
        `const stripe = "${FAKE.stripe}";`,
        `const maps = "${FAKE.google}";`,
        `const dbPassword = "${FAKE.password}";`,
        `const token = "${FAKE.random}";`,
        `export const total = ${CODE_MARKER}();`,
      ].join('\n'),
    },
    { name: 'deploy/id_rsa.js', content: FAKE.privateKey },
  ];

  it('the response holds only masked previews and fingerprints', async () => {
    const res = await runCheck(devToProd({ files: filesWithSecrets() }));

    expect(res.status).toBe(201);
    for (const secret of secrets) expect(res.text).not.toContain(secret);
    expect(res.text).not.toContain(CODE_MARKER);

    const byType = Object.fromEntries(res.body.findings.map((f) => [f.type, f]));
    expect(byType.aws_access_key_id.masked).toBe('AKIA****');
    expect(byType.github_token.masked).toBe('ghp_****');
    expect(byType.private_key.masked).toBe('****');
    expect(byType.hardcoded_password.masked).toBe('****');
    expect(byType.random_string.masked).toBe('****');
    expect(res.body.findings.filter((f) => f.kind === 'secret')).toHaveLength(7);
  });

  it('a raw read of every collection finds no secret and no code', async () => {
    await runCheck(devToProd({ files: filesWithSecrets() })).expect(201);

    const everything = await rawDatabaseText();

    for (const secret of secrets) expect(everything).not.toContain(secret);
    expect(everything).not.toContain(CODE_MARKER);

    const [raw] = await mongoose.connection.db.collection('checks').find({}).toArray();
    const allowed = ['_id', 'kind', 'type', 'severity', 'file', 'line', 'masked', 'setting', 'fingerprint', 'fix', 'covered', 'expected'];
    for (const finding of raw.findings) {
      for (const field of Object.keys(finding)) expect(allowed).toContain(field);
    }
    expect(Object.keys(raw).sort()).toEqual(
      ['__v', '_id', 'blockingReasons', 'createdAt', 'debtCounts', 'filesChecked', 'filesRemoved', 'findings', 'projectId', 'score', 'sourceEnvId', 'targetEnvId', 'updatedAt', 'verdict'].sort(),
    );
  });

  it('a refused request with secrets leaves them out of the error and the database', async () => {
    const files = filesWithSecrets();
    const res = await runCheck(devToProd({ files, removedFiles: [files[0].name] }));

    expectStandardError(res, 400, 'removedFiles');
    for (const secret of secrets) expect(res.text).not.toContain(secret);
    expect(res.text).not.toContain(CODE_MARKER);
    const everything = await rawDatabaseText();
    for (const secret of secrets) expect(everything).not.toContain(secret);
    expect(await Check.countDocuments()).toBe(0);
  });
});
