import { MongoMemoryReplSet } from 'mongodb-memory-server-core';

/** A throwaway in-memory MongoDB. A replica set, because stock movements need transactions. */
export function startReplSet(): Promise<MongoMemoryReplSet> {
  return MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
}

/**
 * Points the app at `uri` and switches every outside service off. Set explicitly, so a
 * developer's .env (which ConfigModule only uses for missing values) can never leak in.
 */
export function useTestEnvironment(uri: string): void {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGODB_URI: uri,
    JWT_ACCESS_SECRET: 'integration-access',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_SECRET: 'integration-refresh',
    JWT_REFRESH_EXPIRES_IN: '7d',
    BCRYPT_SALT_ROUNDS: '4',
    CORS_ORIGIN: 'http://localhost:5173',
    ANTHROPIC_API_KEY: '',
    LINE_CHANNEL_ACCESS_TOKEN: '',
    LINE_CHANNEL_SECRET: '',
  });
}
