import { Types } from 'mongoose';
import { StockOverviewService } from '../../src/inventory/stock-overview.service';
import { createStock, type StockFixture } from './fixtures';
import { createTestApp, type TestApp } from './test-app';

describe('stock overview', () => {
  let testApp: TestApp;
  let stock: StockFixture;
  let other: StockFixture;
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

  beforeAll(async () => {
    testApp = await createTestApp();
    stock = await createStock(testApp, 10);
    other = await createStock(testApp, 4);
    const movement = (
      movementType: string,
      createdAt: Date,
      unitCost: number,
      unit = stock.unitCode,
      zoneId = stock.warehouseId,
    ) => ({
      ingredientId: new Types.ObjectId(stock.ingredientId),
      zoneId: new Types.ObjectId(zoneId),
      quantity: 3,
      unit,
      movementType,
      unitCost,
      createdAt,
    });
    await testApp.connection.collection('stockMovements').insertMany([
      movement('STOCK_IN', daysAgo(400), 11),
      movement('STOCK_IN', daysAgo(200), 25),
      // Free goods and a purchase from before a unit change say nothing about today's price.
      movement('STOCK_IN', daysAgo(150), 0),
      movement('STOCK_IN', daysAgo(120), 999, 'OLD_UNIT'),
      movement('STOCK_OUT', daysAgo(5), 20),
      movement('STOCK_OUT', daysAgo(2), 20, stock.unitCode, stock.kitchenId),
    ]);
  });
  afterAll(() => testApp.close());

  it('knows the last price paid and when each zone last moved', async () => {
    const { rows } = await testApp.app.get(StockOverviewService).getOverview();
    expect(rows).toHaveLength(2);
    const row = rows.find((item) => item.ingredientId === stock.ingredientId);
    expect(row).toMatchObject({ quantity: 10, lastPurchaseCost: 25 });
    expect(row?.zones).toHaveLength(1);
    const lastMoved = row?.zones[0].lastMovedAt?.getTime() ?? 0;
    expect(Math.abs(lastMoved - daysAgo(5).getTime())).toBeLessThan(60_000);
    const never = rows.find((item) => item.ingredientId === other.ingredientId);
    expect(never).toMatchObject({ lastPurchaseCost: null, lastMovedAt: null });
  });

  it('answers for chosen ingredients with the same figures', async () => {
    const service = testApp.app.get(StockOverviewService);
    const all = await service.getOverview();
    const one = await service.getOverview({
      ingredientIds: [stock.ingredientId],
    });
    expect(one.rows).toEqual(
      all.rows.filter((row) => row.ingredientId === stock.ingredientId),
    );
  });

  it('shows a zone-bound user only their own zones', async () => {
    const { rows, isWholeRestaurant } = await testApp.app
      .get(StockOverviewService)
      .getOverview({ zoneIds: [stock.kitchenId] });
    expect(isWholeRestaurant).toBe(false);
    expect(
      rows.find((row) => row.ingredientId === stock.ingredientId)?.quantity,
    ).toBe(0);
  });
});
