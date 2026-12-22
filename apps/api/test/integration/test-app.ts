import { getConnectionToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { Connection } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { Role } from '../../src/roles/schemas/role.schema';
import { User } from '../../src/users/schemas/user.schema';

export const TEST_PASSWORD = 'integration-only';

export interface TestApp {
  app: NestExpressApplication;
  connection: Connection;
  http: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

/** The whole application on this test file's own empty database (see environment.ts). */
export async function createTestApp(): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  // Without a listening server supertest opens and closes one per request, and about 1 request in
  // 1,000 then hits a port that is just closing (socket hang up).
  await app.listen(0, '127.0.0.1');
  const connection = app.get<Connection>(getConnectionToken());
  await Promise.all(
    Object.values(connection.models).map((model) => model.init()),
  );
  return {
    app,
    connection,
    http: () => request(app.getHttpServer()),
    close: () => app.close(),
  };
}

export async function createUser(
  { connection }: TestApp,
  options: {
    username: string;
    permissions: string[];
    zoneIds?: string[];
    allZoneAccess?: boolean;
  },
): Promise<string> {
  const role = await connection.model<Role>(Role.name).create({
    name: `ROLE_${options.username}`,
    permissions: options.permissions,
    allZoneAccess: options.allZoneAccess ?? false,
  });
  const user = await connection.model<User>(User.name).create({
    username: options.username,
    email: `${options.username}@example.test`,
    name: options.username,
    passwordHash: await bcrypt.hash(TEST_PASSWORD, 4),
    roleId: role._id,
    zoneIds: options.zoneIds ?? [],
  });
  return user._id.toString();
}

export async function login(app: TestApp, username: string): Promise<string> {
  const response = await app
    .http()
    .post('/api/auth/login')
    .send({ username, password: TEST_PASSWORD })
    .expect(201);
  return (response.body as { data: { accessToken: string } }).data.accessToken;
}
