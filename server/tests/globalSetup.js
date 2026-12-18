import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';

// D31: every test run gets its own database, so two runs (or a run and a dev server)
// can never change each other's data. Runs once per `vitest run`, in the main process.

const DEFAULT_TEST_URI = 'mongodb://127.0.0.1:27018/releasegate_test';
const TEST_SUFFIX = '_test';

function databaseName(uri) {
  return new URL(uri).pathname.replace(/^\//, '');
}

function assertTestDatabase(uri) {
  const name = databaseName(uri);
  if (!name.endsWith(TEST_SUFFIX)) {
    throw new Error(`Refusing to run tests: database "${name}" does not end in "${TEST_SUFFIX}".`);
  }
}

// releasegate_test -> releasegate_<12 hex>_test
function runDatabaseUri(baseUri) {
  const url = new URL(baseUri);
  const base = databaseName(baseUri).slice(0, -TEST_SUFFIX.length);
  url.pathname = `/${base}_${randomBytes(6).toString('hex')}${TEST_SUFFIX}`;
  return url.toString();
}

export default function setup(project) {
  const baseUri = process.env.MONGODB_URI_TEST ?? DEFAULT_TEST_URI;
  assertTestDatabase(baseUri);
  const uri = runDatabaseUri(baseUri);
  assertTestDatabase(uri);
  project.provide('testDbUri', uri);

  // Runs when the run ends, pass or fail. The guard is checked again before dropping.
  return async function teardown() {
    assertTestDatabase(uri);
    const connection = await mongoose.createConnection(uri).asPromise();
    try {
      await connection.dropDatabase();
    } finally {
      await connection.close();
    }
  };
}
