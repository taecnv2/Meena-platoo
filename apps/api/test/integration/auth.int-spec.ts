import { createTestApp, createUser, login, type TestApp } from './test-app';

describe('authentication over HTTP', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
    await testApp.connection
      .model('Zone')
      .create({ name: 'ครัว', code: 'KITCHEN', type: 'KITCHEN' });
    await createUser(testApp, {
      username: 'reader',
      permissions: ['zones.read'],
    });
  });
  afterAll(() => testApp.close());

  it('returns zones in the success envelope to a signed-in user', async () => {
    const token = await login(testApp, 'reader');
    const response = await testApp
      .http()
      .get('/api/zones')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(response.body).toMatchObject({
      success: true,
      data: [{ code: 'KITCHEN' }],
    });
  });

  it('refuses a request without a token', async () => {
    await testApp.http().get('/api/zones').expect(401);
  });

  it('refuses a signed-in user without the permission', async () => {
    const token = await login(testApp, 'reader');
    await testApp
      .http()
      .get('/api/users')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });
});
