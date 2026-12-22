import { Types } from 'mongoose';
import { createStock, type StockFixture } from './fixtures';
import { createTestApp, createUser, login, type TestApp } from './test-app';

const ZONE_REPORTS = [
  'ledger',
  'inventory',
  'inventory/export',
  'waste',
  'waste/export',
  'cost-breakdown',
  'cost',
  'cost/export',
  'zone',
  'zone/export',
  'requisition',
  'requisition/export',
  'usage-variance',
];
const DATES = 'dateFrom=2026-06-01&dateTo=2026-06-10&format=csv';

describe('reports by zone', () => {
  let testApp: TestApp;
  let stock: StockFixture;
  let kitchenToken: string;
  let ownerToken: string;

  beforeAll(async () => {
    testApp = await createTestApp();
    stock = await createStock(testApp, 10);
    const used = (zoneId: string, totalCost: number) => ({
      ingredientId: new Types.ObjectId(stock.ingredientId),
      zoneId: new Types.ObjectId(zoneId),
      quantity: 1,
      unit: stock.unitCode,
      movementType: 'STOCK_OUT',
      unitCost: totalCost,
      totalCost,
      createdAt: new Date('2026-06-05T05:00:00.000Z'),
    });
    await testApp.connection
      .collection('stockMovements')
      .insertMany([used(stock.kitchenId, 30), used(stock.warehouseId, 500)]);
    await testApp.connection
      .collection('ingredients')
      .updateMany({}, { $set: { minimumStock: 5 } });
    const permissions = ['reports.read', 'reports.export'];
    await createUser(testApp, {
      username: 'kitchen',
      permissions,
      zoneIds: [stock.kitchenId],
    });
    await createUser(testApp, {
      username: 'owner',
      permissions,
      allZoneAccess: true,
    });
    kitchenToken = await login(testApp, 'kitchen');
    ownerToken = await login(testApp, 'owner');
  });
  afterAll(() => testApp.close());

  const get = (path: string, token: string) =>
    testApp
      .http()
      .get(`/api/reports/${path}`)
      .set('Authorization', `Bearer ${token}`);
  const data = async <T>(path: string, token: string) =>
    ((await get(path, token).expect(200)).body as { data: T }).data;

  it.each(ZONE_REPORTS)(
    '%s refuses a zone the user does not have',
    async (name) => {
      const query = `${name}?${DATES}&zoneId=`;
      await get(query + stock.warehouseId, kitchenToken).expect(403);
      await get(query + stock.kitchenId, kitchenToken).expect(200);
      await get(query + stock.warehouseId, ownerToken).expect(200);
    },
  );

  it('covers only the user’s own zones when none is chosen', async () => {
    type Cost = { totalCost: number };
    expect(await data<Cost>(`cost?${DATES}`, kitchenToken)).toMatchObject({
      totalCost: 30,
    });
    expect(await data<Cost>(`cost?${DATES}`, ownerToken)).toMatchObject({
      totalCost: 530,
    });
    const breakdown = await data<{ total: { cost: number } }>(
      `cost-breakdown?${DATES}`,
      kitchenToken,
    );
    expect(breakdown.total.cost).toBe(30);
    const zones = await data<Array<{ zoneId: string }>>(
      `zone?${DATES}`,
      kitchenToken,
    );
    expect(zones.map((zone) => zone.zoneId)).toEqual([stock.kitchenId]);
    const ledger = await data<{ rows: Array<{ totalOut: number }> }>(
      `ledger?${DATES}`,
      kitchenToken,
    );
    expect(ledger.rows.map((row) => row.totalOut)).toEqual([1]);
  });

  it('judges low stock by the whole restaurant, not by the zones shown', async () => {
    const rows = await data<
      Array<{ totalQuantity: number; stockStatus: string }>
    >(`inventory?${DATES}`, kitchenToken);
    expect(rows).toMatchObject([{ totalQuantity: 0, stockStatus: 'NORMAL' }]);
  });

  it('explains a date or id that is not one', async () => {
    await get('cost?dateFrom=2026-02-31', ownerToken).expect(400);
    await get('cost?zoneId=abc', ownerToken).expect(400);
    await get('cost?dateFrom=&zoneId=', ownerToken).expect(200);
  });

  it('leaves moves between the user’s own zones out of the ledger, and keeps the others', async () => {
    const coldRoom = await createStock(testApp, 0);
    await createUser(testApp, {
      username: 'manager',
      permissions: ['reports.read'],
      zoneIds: [stock.warehouseId, stock.kitchenId],
    });
    const token = await login(testApp, 'manager');
    const move = async (toZoneId: string, quantity: number) => {
      const id = new Types.ObjectId();
      const createdAt = new Date('2026-06-15T05:00:00.000Z');
      const from = new Types.ObjectId(stock.warehouseId);
      const to = new Types.ObjectId(toZoneId);
      await testApp.connection.collection('transfers').insertOne({
        _id: id,
        fromZoneId: from,
        toZoneId: to,
        status: 'COMPLETED',
        items: [],
        createdAt,
      });
      const half = (movementType: string, zoneId: Types.ObjectId) => ({
        ingredientId: new Types.ObjectId(stock.ingredientId),
        zoneId,
        quantity,
        unit: stock.unitCode,
        movementType,
        referenceType: 'TRANSFER',
        referenceId: id,
        createdAt,
      });
      await testApp.connection
        .collection('stockMovements')
        .insertMany([half('TRANSFER_OUT', from), half('TRANSFER_IN', to)]);
    };
    await move(stock.kitchenId, 10);
    await move(coldRoom.kitchenId, 3);
    const days = 'dateFrom=2026-06-14&dateTo=2026-06-16';
    type Ledger = { rows: Array<{ totalIn: number; totalOut: number }> };
    const totals = async (query: string) =>
      (await data<Ledger>(`ledger?${query}`, token)).rows.map((row) => [
        row.totalIn,
        row.totalOut,
      ]);
    expect(await totals(days)).toEqual([[0, 3]]);
    // One zone alone still shows everything that came in and went out of it.
    expect(await totals(`${days}&zoneId=${stock.warehouseId}`)).toEqual([
      [0, 13],
    ]);
  });
});
