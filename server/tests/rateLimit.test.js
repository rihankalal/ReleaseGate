import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { TEST_FINGERPRINT_KEY } from './helpers.js';

describe('request limit', () => {
  it('answers 429 once an address passes the limit', async () => {
    const api = request(createApp({ fingerprintKey: TEST_FINGERPRINT_KEY, requestsPerMinute: 2 }));
    await api.get('/api/health').expect(200);
    await api.get('/api/health').expect(200);
    const refused = await api.get('/api/health').expect(429);
    expect(refused.body.error.message).toMatch(/too many requests/i);
    expect(refused.headers['x-powered-by']).toBeUndefined();
  });
});

it('tells the browser to load and frame nothing from the API', async () => {
  const { headers } = await request(createApp({ fingerprintKey: TEST_FINGERPRINT_KEY })).get('/api/health').expect(200);
  expect(headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' });
  expect(headers['content-security-policy']).toContain("default-src 'none'");
});
