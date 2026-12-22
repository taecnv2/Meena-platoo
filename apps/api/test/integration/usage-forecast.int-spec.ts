import { Types } from 'mongoose';
import {
  addDays,
  businessDate,
} from '../../src/common/utils/business-date.util';
import { Ingredient } from '../../src/ingredients/schemas/ingredient.schema';
import type { HomeInsight } from '../../src/insights/home-insight.service';
import type { IngredientInsight } from '../../src/insights/ingredient-insight.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { UsageForecastService } from '../../src/inventory/usage-forecast.service';
import { weekdayIndex } from '../../src/inventory/usage-forecast.util';
import { Notification } from '../../src/notifications/schemas/notification.schema';
import type { ReorderSuggestions } from '../../src/procurement/procurement.service';
import { createStock, type StockFixture } from './fixtures';
import { createTestApp, createUser, login, type TestApp } from './test-app';

type Body<T> = { data: T };

describe('weekday forecast and zone minimums', () => {
  let testApp: TestApp;
  let fish: StockFixture;
  let salt: StockFixture;
  let manager: string;
  let cook: string;
  let cookId: string;
  const today = businessDate();
  const at = (date: string, time = '12:00') =>
    new Date(`${date}T${time}:00+07:00`);
  const isWeekend = (date: string) => weekdayIndex(date) >= 5;

  const get = async <T>(path: string, token: string, status = 200) =>
    (
      (
        await testApp
          .http()
          .get(`/api${path}`)
          .set('Authorization', `Bearer ${token}`)
          .expect(status)
      ).body as Body<T>
    ).data;
  const setMinimum = (
    zoneId: string,
    ingredientId: string,
    minimumStock: number,
    token = manager,
  ) =>
    testApp
      .http()
      .patch('/api/ingredients/zone-minimums')
      .set('Authorization', `Bearer ${token}`)
      .send({ zoneId, items: [{ ingredientId, minimumStock }] });
  const savedMinimums = async (ingredientId: string) =>
    (
      await testApp.connection
        .model<Ingredient>(Ingredient.name)
        .findById(ingredientId)
        .lean()
    )?.zoneMinimums.map((row) => [row.zoneId.toString(), row.quantity]);

  beforeAll(async () => {
    testApp = await createTestApp();
    fish = await createStock(testApp, 1000);
    salt = await createStock(testApp, 50);
    await createUser(testApp, {
      username: 'manager',
      permissions: [
        'ingredients.update',
        'inventory.read',
        'purchasing.create',
      ],
      allZoneAccess: true,
    });
    cookId = await createUser(testApp, {
      username: 'cook',
      permissions: [
        'inventory.read',
        'requisition.create',
        'ingredients.update',
      ],
      zoneIds: [fish.kitchenId],
    });
    manager = await login(testApp, 'manager');
    cook = await login(testApp, 'cook');

    // Ten weeks of sales, typed in the morning after: 6 on weekdays, 20 on Saturday and Sunday.
    const dates = Array.from({ length: 70 }, (_, day) =>
      addDays(today, day - 70),
    );
    const days = dates.map((date) => ({
      _id: new Types.ObjectId(),
      date,
      status: 'ACTIVE',
      lines: [],
    }));
    await testApp.connection.collection('salesDays').insertMany(days);
    await testApp.connection.collection('stockMovements').insertMany(
      days.map((day) => ({
        ingredientId: new Types.ObjectId(fish.ingredientId),
        zoneId: new Types.ObjectId(fish.kitchenId),
        quantity: isWeekend(day.date) ? 20 : 6,
        unit: fish.unitCode,
        movementType: 'AUTO_DEDUCTION',
        referenceType: 'SALES',
        referenceId: day._id,
        unitCost: 20,
        totalCost: 20,
        performedBy: new Types.ObjectId(),
        createdAt: at(addDays(day.date, 1), '00:30'),
      })),
    );
  });
  afterAll(() => testApp.close());

  it('counts sales on the day they were sold, not the day they were typed in', async () => {
    const patterns = await testApp.app.get(UsageForecastService).getPatterns();
    const pattern = patterns.get(fish.ingredientId)!;
    expect(pattern.map((factor) => Math.round(factor * 10) / 10)).toEqual([
      0.6, 0.6, 0.6, 0.6, 0.6, 2, 2,
    ]);
    expect(patterns.has(salt.ingredientId)).toBe(false);
  });

  it('shows the weekdays on the ingredient page and in the order list', async () => {
    const page = await get<IngredientInsight>(
      `/insights/ingredients/${fish.ingredientId}`,
      manager,
    );
    expect(page.usageByWeekday).toHaveLength(7);
    expect(page.usageByWeekday![6]).toBeGreaterThan(
      page.usageByWeekday![0] * 3,
    );
    const none = await get<IngredientInsight>(
      `/insights/ingredients/${salt.ingredientId}`,
      manager,
    );
    expect(none.usageByWeekday).toBeNull();

    await testApp.connection
      .collection('zoneStocks')
      .updateOne(
        { ingredientId: new Types.ObjectId(fish.ingredientId) },
        { $set: { quantity: 1 } },
      );
    const { rows } = await get<ReorderSuggestions>(
      '/procurement/reorder?days=6',
      manager,
    );
    const row = rows.find((item) => item.ingredientId === fish.ingredientId)!;
    // Six days and one of waiting are a whole week, whatever today is.
    expect(row.expectedUsage).toBeCloseTo(row.averageDailyUsage * 7, 1);
    expect(row.suggestedQuantity).toBe(Math.ceil(row.expectedUsage - 1));
    expect(row.usageByWeekday).toHaveLength(7);
  });

  it('suggests a zone minimum from its two busiest days', async () => {
    const rows = await get<
      Array<{ ingredientId: string; suggestedMinimum: number }>
    >(`/inventory/zone-usage?zoneId=${fish.kitchenId}`, cook);
    expect(rows).toHaveLength(1);
    expect(rows[0].ingredientId).toBe(fish.ingredientId);
    expect(rows[0].suggestedMinimum).toBeGreaterThanOrEqual(36);
    expect(rows[0].suggestedMinimum).toBeLessThanOrEqual(48);
    await get(`/inventory/zone-usage?zoneId=${salt.kitchenId}`, cook, 403);
  });

  it('keeps one minimum per zone and logs what changed', async () => {
    await setMinimum(fish.kitchenId, salt.ingredientId, 4).expect(200);
    await setMinimum(salt.kitchenId, salt.ingredientId, 7).expect(200);
    await setMinimum(fish.kitchenId, salt.ingredientId, 5).expect(200);
    expect(await savedMinimums(salt.ingredientId)).toEqual([
      [salt.kitchenId, 7],
      [fish.kitchenId, 5],
    ]);
    const same = await setMinimum(fish.kitchenId, salt.ingredientId, 5).expect(
      200,
    );
    expect((same.body as Body<{ updated: number }>).data.updated).toBe(0);
    await setMinimum(salt.kitchenId, salt.ingredientId, 0).expect(200);
    expect(await savedMinimums(salt.ingredientId)).toEqual([
      [fish.kitchenId, 5],
    ]);
    const logs = await testApp.connection
      .collection('auditLogs')
      .find({ action: 'INGREDIENT_UPDATED' })
      .toArray();
    expect(logs).toHaveLength(4);
  });

  it('refuses the main warehouse and zones of other people', async () => {
    await setMinimum(fish.warehouseId, salt.ingredientId, 5).expect(400);
    await setMinimum(salt.kitchenId, salt.ingredientId, 5, cook).expect(403);
    await setMinimum(fish.kitchenId, salt.ingredientId, -1).expect(400);
  });

  it('lists an item at the minimum of the zone, and tells its staff once', async () => {
    const inventory = testApp.app.get(InventoryService);
    const move = (type: 'increment' | 'decrement', quantity: number) =>
      inventory.withTransaction((session) =>
        inventory[type](
          {
            ingredientId: salt.ingredientId,
            zoneId: fish.kitchenId,
            quantity,
            unit: salt.unitCode,
            movementType: type === 'increment' ? 'TRANSFER_IN' : 'STOCK_OUT',
            referenceType: 'STOCK_OUT',
            referenceId: null,
            unitCost: 0,
            performedBy: salt.userId,
          },
          session,
        ),
      );
    const notices = () =>
      testApp.connection
        .model<Notification>(Notification.name)
        .find({ userId: cookId, type: 'STOCK_LOW' })
        .lean();
    const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

    await move('increment', 8);
    let home = await get<HomeInsight>('/insights/home', cook);
    const saltRow = () =>
      home.lowStock.find((row) => row.ingredientId === salt.ingredientId);
    expect(saltRow()).toBeUndefined();

    await move('decrement', 3);
    await settle();
    await move('decrement', 1);
    await settle();
    const sent = await notices();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      entity: 'Zone',
      message: 'ควรเบิกเพิ่ม: ปลาทู',
    });
    home = await get<HomeInsight>('/insights/home', cook);
    expect(saltRow()).toMatchObject({
      quantity: 4,
      minimumStock: 5,
      warehouseQuantity: 50,
    });
    expect(saltRow()!.suggestedQuantity).toBeGreaterThanOrEqual(1);
  });
});
