import { beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../src/db.js';

const DEFAULT_TEST_URI = 'mongodb://127.0.0.1:27018/releasegate_test';
const TEST_URI = process.env.MONGODB_URI_TEST ?? DEFAULT_TEST_URI;

// Safety: tests clear their database, so never run them against anything but a *_test database.
const dbName = new URL(TEST_URI).pathname.replace(/^\//, '');
if (!dbName.endsWith('_test')) {
  throw new Error(`Refusing to run tests: database "${dbName}" does not end in "_test".`);
}

// A fixed key, so fingerprints are the same on every run. Not a real secret.
process.env.FINGERPRINT_KEY = 'test-only-fingerprint-key-0123456789abcdef';

beforeAll(async () => {
  await connectDb(TEST_URI);
  // Build unique indexes (such as project nameKey) before any test relies on them.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

// Every test starts from an empty database (AC-57). deleteMany, not drop, so indexes stay.
beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await disconnectDb();
});
