// Reads the server's settings once, and stops with a clear message if any are missing.

const DEFAULT_PORT = 4000;
const MIN_FINGERPRINT_KEY_LENGTH = 32;

export function loadConfig(env = process.env) {
  const problems = [];

  const mongodbUri = (env.MONGODB_URI ?? '').trim();
  if (!mongodbUri) {
    problems.push('MONGODB_URI is missing. Copy server/.env.example to server/.env.');
  }

  const fingerprintKey = (env.FINGERPRINT_KEY ?? '').trim();
  if (fingerprintKey.length < MIN_FINGERPRINT_KEY_LENGTH) {
    problems.push(
      `FINGERPRINT_KEY must be at least ${MIN_FINGERPRINT_KEY_LENGTH} characters. ` +
        'See server/.env.example for how to make one.',
    );
  }

  const rawPort = (env.PORT ?? '').trim();
  const port = rawPort === '' ? DEFAULT_PORT : Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    problems.push(`PORT must be a whole number from 1 to 65535 (got "${rawPort}").`);
  }

  if (problems.length > 0) {
    throw new Error(`Server settings are not valid:\n- ${problems.join('\n- ')}`);
  }

  return Object.freeze({ port, mongodbUri, fingerprintKey });
}
