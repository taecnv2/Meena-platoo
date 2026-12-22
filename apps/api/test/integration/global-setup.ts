import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { startReplSet } from './mongo';

declare global {
  var integrationMongo: MongoMemoryReplSet | undefined;
}

export default async function globalSetup(): Promise<void> {
  globalThis.integrationMongo = await startReplSet();
  process.env.INTEGRATION_MONGODB_URI = globalThis.integrationMongo.getUri();
}
