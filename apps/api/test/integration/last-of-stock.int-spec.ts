import { createStock, stockOf, type StockFixture } from './fixtures';
import { createTestApp, createUser, login, type TestApp } from './test-app';

/** 0.3 - 0.2 is 0.09999999999999998 to a computer: the last 0.1 must still be usable. */
describe('using the last of an item', () => {
  let testApp: TestApp;
  let token: string;
  let stock: StockFixture;

  const issue = (quantity: number) =>
    testApp
      .http()
      .post('/api/inventory/stock-out')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ingredientId: stock.ingredientId,
        zoneId: stock.warehouseId,
        quantity,
      });

  beforeAll(async () => {
    testApp = await createTestApp();
    stock = await createStock(testApp, 0.3);
    await createUser(testApp, {
      username: 'last-of-stock',
      permissions: ['inventory.create'],
      allZoneAccess: true,
    });
    token = await login(testApp, 'last-of-stock');
  });
  afterAll(() => testApp.close());

  it('empties the zone exactly, and not a gram more', async () => {
    await issue(0.2).expect(201);
    await issue(0.1001).expect(409);
    await issue(0.1).expect(201);
    expect(await stockOf(testApp, stock.ingredientId, stock.warehouseId)).toBe(
      0,
    );
    await issue(0.0001).expect(409);
  });
});
