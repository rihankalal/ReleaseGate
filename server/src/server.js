import { loadConfig } from './config.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

try {
  await connectDb(config.mongodbUri);
} catch (err) {
  console.error(`Could not connect to MongoDB. Is the Docker container running (npm run db:up)? ${err.message}`);
  process.exit(1);
}

createApp({ fingerprintKey: config.fingerprintKey }).listen(config.port, () => {
  console.log(`ReleaseGate server listening on port ${config.port}`);
});
