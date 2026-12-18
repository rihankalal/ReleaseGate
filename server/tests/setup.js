import { beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../src/db.js';
import { TEST_FINGERPRINT_KEY } from './helpers.js';

const DEFAULT_TEST_URI = 'mongodb://127.0.0.1:27018/releasegate_test';
const TEST_URI = process.env.MONGODB_URI_TEST ?? DEFAULT_TEST_URI;

// Safety: tests clear their database, so never run them against anything but a *_test database.
const dbName = new URL(TEST_URI).pathname.replace(/^\//, '');
if (!dbName.endsWith('_test')) {
  throw new Error(`Refusing to run tests: database "${dbName}" does not end in "_test".`);
}

// The same fixed test key the app gets through testApp(). Not a real secret.
process.env.FINGERPRINT_KEY = TEST_FINGERPRINT_KEY;

beforeAll(async () => {
  // Also builds the indexes of the models the test file imported.
  await connectDb(TEST_URI);
});

// Every test starts from an empty database (AC-57). deleteMany, not drop, so indexes stay.
beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await disconnectDb();
});
