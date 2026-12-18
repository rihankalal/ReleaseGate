// npm run seed: fills "Demo project" in the database named by MONGODB_URI. Safe to run again.

import { loadConfig } from '../config.js';
import { connectDb, disconnectDb } from '../db.js';
import { todayIST } from '../services/clock.js';
import { DEMO_PROJECT_NAME, seedDemo } from './demo.js';

try {
  const config = loadConfig();
  await connectDb(config.mongodbUri);
  const { projectId } = await seedDemo({ fingerprintKey: config.fingerprintKey, today: todayIST() });
  console.log(`"${DEMO_PROJECT_NAME}" is ready (id ${projectId}).`);
} catch (err) {
  console.error(`Seed failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
