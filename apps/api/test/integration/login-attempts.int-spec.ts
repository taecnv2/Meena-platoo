import { LoginAttempt } from '../../src/auth/schemas/login-attempt.schema';
import {
  createTestApp,
  createUser,
  login,
  TEST_PASSWORD,
  type TestApp,
} from './test-app';

const LIMIT = 10;
const LOCKED = 423;

describe('guessing a password', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
    for (const username of ['guessed', 'other', 'careless', 'parallel']) {
      await createUser(testApp, { username, permissions: [] });
    }
    await createUser(testApp, {
      username: 'admin',
      permissions: ['users.update'],
    });
  });
  afterAll(() => testApp.close());

  const attempt = (username: string, password: string) =>
    testApp.http().post('/api/auth/login').send({ username, password });
  const fail = async (username: string, times: number) => {
    for (let i = 0; i < times; i += 1) {
      await attempt(username, 'wrong').expect(401);
    }
  };

  it('stops after 10 wrong passwords, even with the right one, and only for that name', async () => {
    await fail('guessed', LIMIT);
    const response = await attempt('GUESSED', TEST_PASSWORD).expect(LOCKED);
    expect((response.body as { message: string }).message).toMatch(
      /อีก 15 นาที/,
    );
    await login(testApp, 'other');
  });

  it('lets the person in again once the time is up', async () => {
    await testApp.connection
      .model(LoginAttempt.name)
      .updateOne(
        { _id: 'guessed' },
        { expiresAt: new Date(Date.now() - 1000) },
      );
    await attempt('guessed', 'wrong').expect(401);
    await login(testApp, 'guessed');
  });

  it('starts counting afresh after a successful sign-in', async () => {
    await fail('careless', LIMIT - 1);
    await login(testApp, 'careless');
    await fail('careless', LIMIT - 1);
    await login(testApp, 'careless');
  });

  it('cannot be passed by sending many guesses at once', async () => {
    const responses = await Promise.all(
      Array.from({ length: 30 }, () => attempt('parallel', 'wrong')),
    );
    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 401)).toHaveLength(LIMIT);
    expect(statuses.filter((status) => status === LOCKED)).toHaveLength(20);
  });

  it('answers the same for a name that does not exist', async () => {
    await fail('nobody', LIMIT);
    await attempt('nobody', 'wrong').expect(LOCKED);
  });

  it('is lifted when the owner resets the password', async () => {
    const id = await createUser(testApp, {
      username: 'forgetful',
      permissions: [],
    });
    await fail('forgetful', LIMIT);
    await attempt('forgetful', TEST_PASSWORD).expect(LOCKED);
    const token = await login(testApp, 'admin');
    await testApp
      .http()
      .patch(`/api/users/${id}/reset-password`)
      .set('Authorization', `Bearer ${token}`)
      .send({ newPassword: 'brand-new-1' })
      .expect(200);
    await attempt('forgetful', 'brand-new-1').expect(201);
  });

  it('refuses an overlong name', async () => {
    await attempt('a'.repeat(101), 'wrong').expect(400);
  });
});
