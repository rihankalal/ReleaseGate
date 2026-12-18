import mongoose from 'mongoose';

// Fail at once when the database is down, instead of queueing queries until a timeout.
mongoose.set('bufferCommands', false);
// Models are imported before the connection exists, so they must not try to build
// collections or indexes on import (that fails with buffering off). connectDb builds them.
mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);

const SERVER_SELECTION_TIMEOUT_MS = 5000;

// Connects, then builds the indexes of every registered model (such as the unique
// project nameKey, D13). Callers import the app, and with it the models, first.
export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS });
  await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));
}

export async function disconnectDb() {
  await mongoose.disconnect();
}

export function isDbConnected() {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
