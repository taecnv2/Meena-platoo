import { randomUUID } from 'node:crypto';
import { useTestEnvironment } from './mongo';

// Runs before each test file loads the app: ConfigModule reads the environment on import.
const uri = new URL(process.env.INTEGRATION_MONGODB_URI ?? '');
uri.pathname = `/it-${randomUUID()}`;
useTestEnvironment(uri.toString());
