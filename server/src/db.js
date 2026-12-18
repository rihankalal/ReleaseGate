import mongoose from 'mongoose';

// Fail at once when the database is down, instead of queueing queries until a timeout.
mongoose.set('bufferCommands', false);

const SERVER_SELECTION_TIMEOUT_MS = 5000;

export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS });
}

export async function disconnectDb() {
  await mongoose.disconnect();
}

export function isDbConnected() {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
