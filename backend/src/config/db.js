import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';

let memoryServer = null;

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
};
