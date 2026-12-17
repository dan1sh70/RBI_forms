import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';

let memoryServer = null;
let restarting = false;

// Start the embedded MongoDB on the app's own data folder and point mongoose at it.
// If that mongod process stops on its own (crash, killed, laptop sleep), every API call
// would fail with ECONNREFUSED until someone restarted the backend by hand: bills, PDFs,
// login, everything. So we watch the process and bring it back on the same data.
const startEmbedded = async () => {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const dbPath = path.resolve(process.cwd(), '.mongodb-data');
  fs.mkdirSync(dbPath, { recursive: true });

  memoryServer = await MongoMemoryServer.create({
    instance: {
      dbPath,
      storageEngine: 'wiredTiger'
    }
  });

  const memUri = memoryServer.getUri();
  const conn = await mongoose.connect(memUri);
  console.log(`Embedded MongoDB connected: ${conn.connection.host} (data: ${dbPath})`);

  const server = memoryServer;
  server.instanceInfo?.instance?.once('instanceClosed', (code, signal) => {
    if (server !== memoryServer || restarting) return; // a planned stop or already replaced
    console.error(`Embedded MongoDB stopped unexpectedly (code ${code}, signal ${signal}). Restarting it...`);
    restartEmbedded();
  });
};

const restartEmbedded = async (attempt = 1) => {
  restarting = true;
  try {
    await mongoose.disconnect().catch(() => {});
    await memoryServer?.stop({ doCleanup: false }).catch(() => {});
    restarting = false;
    await startEmbedded();
  } catch (err) {
    restarting = false;
    const wait = Math.min(30000, 2000 * attempt);
    console.error(`Could not restart embedded MongoDB (${err.message}). Trying again in ${wait / 1000}s.`);
    setTimeout(() => restartEmbedded(attempt + 1), wait);
  }
};

export const connectDB = async () => {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/rbi_forex_billing';
  const useMemory = process.env.USE_MEMORY_DB === 'true';

  if (!useMemory) {
    try {
      const conn = await mongoose.connect(uri, { serverSelectionTimeoutMS: 2500 });
      console.log(`MongoDB connected: ${conn.connection.host}`);
      return;
    } catch (err) {
      console.warn(`Local MongoDB not reachable (${err.message}). Starting embedded MongoDB for testing...`);
    }
  }

  await startEmbedded();
};
