export interface AppConfig {
  port: number;
  nodeEnv: string;
  mongodbUri: string;
  jwt: {
    accessSecret: string;
    accessExpiresIn: string;
    refreshSecret: string;
    refreshExpiresIn: string;
  };
  refreshCookieName: string;
  bcryptSaltRounds: number;
  corsOrigin: string;
  defaultUserPassword: string;
  help: {
    /** Enables Claude answers in the help chat; empty = keyword-matched guide answers only. */
    anthropicApiKey: string;
    aiModel: string;
  };
  line: {
    /** Messaging API channel; empty = the LINE summary stays off. */
    channelAccessToken: string;
    channelSecret: string;
  };
  seed: {
    ownerUsername: string;
    ownerEmail: string;
    ownerPassword: string;
    demoData: boolean;
    replaceIngredients: boolean;
    resetRoles: boolean;
  };
}

export default (): AppConfig => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  mongodbUri: process.env.MONGODB_URI ?? '',
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
  },
  refreshCookieName: process.env.REFRESH_COOKIE_NAME ?? 'meena_refresh',
  bcryptSaltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS ?? '10', 10),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  defaultUserPassword: process.env.DEFAULT_USER_PASSWORD ?? 'Meena1234!',
  help: {
    anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
    aiModel: process.env.HELP_AI_MODEL ?? 'claude-opus-5-5',
  },
  line: {
    channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN ?? '',
    channelSecret: process.env.LINE_CHANNEL_SECRET ?? '',
  },
  seed: {
    ownerUsername: process.env.SEED_OWNER_USERNAME ?? 'owner',
    ownerEmail: process.env.SEED_OWNER_EMAIL ?? 'owner@meenaplatoo.local',
    ownerPassword: process.env.SEED_OWNER_PASSWORD ?? 'ChangeMe123!',
    demoData: process.env.SEED_DEMO_DATA === 'true',
    replaceIngredients: process.env.SEED_REPLACE_INGREDIENTS === 'true',
    resetRoles: process.env.SEED_RESET_ROLES === 'true',
  },
});
