import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { testApp, TEST_FINGERPRINT_KEY } from './helpers.js';

describe('GET /api/health', () => {
  it('returns 200 and reports the database as connected', async () => {
    const res = await request(testApp()).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'connected' });
  });
});

describe('createApp', () => {
  it.each([
    ['no options', undefined],
    ['no key', {}],
    ['an empty key', { fingerprintKey: '   ' }],
  ])('refuses to build the app with %s', (_label, options) => {
    expect(() => createApp(options)).toThrow(/fingerprintKey/);
  });

  it('keeps the key in app.locals for the check route', () => {
    expect(createApp({ fingerprintKey: TEST_FINGERPRINT_KEY }).locals.fingerprintKey).toBe(
      TEST_FINGERPRINT_KEY,
    );
  });
});
