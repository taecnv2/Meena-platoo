import {
  createTestApp,
  createUser,
  login,
  TEST_PASSWORD,
  type TestApp,
} from './test-app';

interface AuthBody {
  data: { accessToken: string; user: { pinnedNavPaths: string[] } };
}

describe('menu pages a user has pinned', () => {
  let testApp: TestApp;
  let cook: string;

  beforeAll(async () => {
    testApp = await createTestApp();
    await createUser(testApp, { username: 'cook', permissions: [] });
    await createUser(testApp, {
      username: 'manager',
      permissions: ['users.read'],
    });
    cook = await login(testApp, 'cook');
  });
  afterAll(() => testApp.close());

  const pin = (token: string, paths: unknown) =>
    testApp
      .http()
      .put('/api/auth/me/pinned-nav')
      .set('Authorization', `Bearer ${token}`)
      .send({ paths });

  /** What the web app is given when this person opens it. */
  const pinsAtSignIn = async (username: string) => {
    const signedIn = await testApp
      .http()
      .post('/api/auth/login')
      .send({ username, password: TEST_PASSWORD })
      .expect(201);
    const refreshed = await testApp
      .http()
      .post('/api/auth/refresh')
      .set('Cookie', signedIn.headers['set-cookie'])
      .expect(201);
    const atLogin = (signedIn.body as AuthBody).data.user.pinnedNavPaths;
    const atRefresh = (refreshed.body as AuthBody).data.user.pinnedNavPaths;
    expect(atRefresh).toEqual(atLogin);
    return atLogin;
  };

  it('starts empty, then follows the account in the order chosen', async () => {
    expect(await pinsAtSignIn('cook')).toEqual([]);
    await pin(cook, ['/stock-counts', '/inventory/stock-in']).expect(200);
    expect(await pinsAtSignIn('cook')).toEqual([
      '/stock-counts',
      '/inventory/stock-in',
    ]);
    expect(await pinsAtSignIn('manager')).toEqual([]);
  });

  it('can be cleared', async () => {
    await pin(cook, ['/waste']).expect(200);
    await pin(cook, []).expect(200);
    expect(await pinsAtSignIn('cook')).toEqual([]);
  });

  it('stays out of the user list', async () => {
    const response = await testApp
      .http()
      .get('/api/users')
      .set('Authorization', `Bearer ${await login(testApp, 'manager')}`)
      .expect(200);
    expect(JSON.stringify(response.body)).not.toContain('pinnedNavPaths');
  });

  it('accepts 8 pages', async () => {
    await pin(
      cook,
      Array.from({ length: 8 }, (_, i) => `/page-${i}`),
    ).expect(200);
  });

  it.each([
    ['more than 8', Array.from({ length: 9 }, (_, i) => `/page-${i}`)],
    ['the same page twice', ['/waste', '/waste']],
    ['another site', ['https://example.com']],
    ['a protocol-relative address', ['//example.com']],
    ['an overlong path', [`/${'a'.repeat(100)}`]],
    ['an object', [{ $ne: null }]],
    ['no list', undefined],
  ])('refuses %s', async (_name, paths) => {
    await pin(cook, paths).expect(400);
  });

  it('refuses a request without a token', async () => {
    await testApp
      .http()
      .put('/api/auth/me/pinned-nav')
      .send({ paths: [] })
      .expect(401);
  });
});
