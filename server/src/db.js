import mongoose from 'mongoose';

// Fail at once when the database is down, instead of queueing queries until a timeout.
mongoose.set('bufferCommands', false);
// Models are imported before the connection exists, so they must not try to build
// collections or indexes on import (that fails with buffering off). connectDb builds them.
mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);

const SERVER_SELECTION_TIMEOUT_MS = 5000;

// Connects, then makes every registered model's indexes match its schema (such as the
// unique project nameKey, D13, and environment projectId + nameKey, D30). syncIndexes also
// drops indexes no schema declares, so the schemas are the single source of truth.
// Callers import the app, and with it the models, first.
export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS });
  for (const model of Object.values(mongoose.models)) {
    await model.syncIndexes();
  }
}

export async function disconnectDb() {
  await mongoose.disconnect();
}

export function isDbConnected() {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
