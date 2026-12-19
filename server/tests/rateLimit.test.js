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
