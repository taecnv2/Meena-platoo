import { createTestApp, createUser, login, type TestApp } from './test-app';

const A = '2026-12-23-whats-new';
const B = '2026-12-24-repeat-requisition';

interface StateBody {
  data: { readIds: string[]; accountCreatedAt: string };
}

describe('announcements a user has read', () => {
  let testApp: TestApp;
  let cook: string;
  let manager: string;

  beforeAll(async () => {
    testApp = await createTestApp();
    await createUser(testApp, { username: 'cook', permissions: [] });
    await createUser(testApp, { username: 'manager', permissions: [] });
    cook = await login(testApp, 'cook');
    manager = await login(testApp, 'manager');
  });
  afterAll(() => testApp.close());

  const getState = async (token: string) => {
    const response = await testApp
      .http()
      .get('/api/announcements/state')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    return (response.body as StateBody).data;
  };
  const markRead = (token: string, ids: unknown) =>
    testApp
      .http()
      .post('/api/announcements/read')
      .set('Authorization', `Bearer ${token}`)
      .send({ ids });

  it('starts empty and says when the account was created', async () => {
    const state = await getState(cook);
    expect(state.readIds).toEqual([]);
    expect(Date.now() - Date.parse(state.accountCreatedAt)).toBeLessThan(
      60_000,
    );
  });

  it('remembers what one person has read, once, and only for them', async () => {
    await markRead(cook, [A, B]).expect(201);
    await markRead(cook, [A]).expect(201);
    expect((await getState(cook)).readIds.sort()).toEqual([A, B]);
    expect((await getState(manager)).readIds).toEqual([]);
  });

  it('accepts the same announcement from two tabs at once', async () => {
    const responses = await Promise.all(
      Array.from({ length: 8 }, () => markRead(manager, [A])),
    );
    expect(responses.map((response) => response.status)).toEqual(
      Array(8).fill(201),
    );
    expect((await getState(manager)).readIds).toEqual([A]);
  });

  it.each([
    ['nothing', []],
    [
      'more than 50',
      Array.from({ length: 51 }, (_, i) => `2026-12-23-item-${i}`),
    ],
    ['an id in another shape', ['whats-new']],
    ['an overlong id', [`2026-12-23-${'a'.repeat(61)}`]],
    ['an object', [{ $ne: null }]],
  ])('refuses %s', async (_name, ids) => {
    await markRead(cook, ids).expect(400);
  });

  it('refuses a request without a token', async () => {
    await testApp.http().get('/api/announcements/state').expect(401);
    await testApp
      .http()
      .post('/api/announcements/read')
      .send({ ids: [A] })
      .expect(401);
  });
});
