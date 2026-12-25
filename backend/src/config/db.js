import mongoose from 'mongoose';

mongoose.set('strictQuery', true);

const MAX_ATTEMPTS = Number(process.env.MONGODB_CONNECT_ATTEMPTS || 5);
const RETRY_DELAY_MS = 5000;

export async function connectDatabase(uri) {
  const options = {
    dbName: process.env.MONGODB_DB || 'aser_console',
    serverSelectionTimeoutMS: 15000
  };

  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(uri, options);
      if (attempt > 1) console.log(`MongoDB connected on attempt ${attempt}`);
      return mongoose.connection;
    } catch (err) {
      if (attempt >= MAX_ATTEMPTS) throw err;
      console.warn(
        `MongoDB connection attempt ${attempt}/${MAX_ATTEMPTS} failed (${err.name}). ` +
          `Retrying in ${RETRY_DELAY_MS / 1000}s... If this keeps happening, check your IP in Atlas Network Access.`
      );
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
  }
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
