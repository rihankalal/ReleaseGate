import { createApp } from '../src/app.js';

// A fixed key, so fingerprints are the same on every run. Not a real secret.
export const TEST_FINGERPRINT_KEY = 'test-only-fingerprint-key-0123456789abcdef';

/** The app as the tests use it, with the test fingerprint key. */
export function testApp() {
  return createApp({ fingerprintKey: TEST_FINGERPRINT_KEY });
}
