import { Types } from 'mongoose';
import { Ingredient } from '../../src/ingredients/schemas/ingredient.schema';
import { ZoneStock } from '../../src/inventory/schemas/zone-stock.schema';
import type { HomeInsight } from '../../src/insights/home-insight.service';
import { Notification } from '../../src/notifications/schemas/notification.schema';
import { DailyDigestService } from '../../src/procurement/daily-digest.service';
import type {
  CountRound,
  CountScheduleRow,
} from '../../src/stock-counts/count-rounds.util';
import { StockCount } from '../../src/stock-counts/schemas/stock-count.schema';
import { Unit } from '../../src/units/schemas/unit.schema';
import { Zone } from '../../src/zones/schemas/zone.schema';
import { nextCode } from './fixtures';
import { createTestApp, createUser, login, type TestApp } from './test-app';

type Body<T> = { data: T };
type Rounds = { rounds: CountRound[]; schedule: CountScheduleRow[] };

describe('count rounds', () => {
  let testApp: TestApp;
  let manager: string;
  let counter: string;
  let counterId: string;
  let kitchenId: string;
  let barId: string;
  let unitId: string;
  const meat = new Types.ObjectId();
  const dry = new Types.ObjectId();
  /** Kitchen goods: beef is dear, salt is not, rice is dear only by how much is used. */
  let beef: string;
  let salt: string;
  let rice: string;
  let pork: string;

  const add = async (
    name: string,
    categoryId: Types.ObjectId,
    cost: number,
  ) => {
    const row = await testApp.connection
      .model<Ingredient>(Ingredient.name)
      .create({
        code: nextCode('CR'),
        name,
        categoryId,
        baseUnitId: unitId,
        defaultCost: cost,
      });
    await testApp.connection
      .model<ZoneStock>(ZoneStock.name)
      .create({ ingredientId: row._id, zoneId: kitchenId, quantity: 1 });
    return row._id.toString();
  };
  const used = (ingredientId: string, totalCost: number, daysAgo: number) =>
    testApp.connection.collection('stockMovements').insertOne({
      ingredientId: new Types.ObjectId(ingredientId),
      zoneId: new Types.ObjectId(kitchenId),
      movementType: 'STOCK_OUT',
      referenceType: 'STOCK_OUT',
      quantity: 1,
      unit: 'KG',
      unitCost: totalCost,
      totalCost,
      createdAt: new Date(Date.now() - daysAgo * 86_400_000),
    });
  const get = async <T>(path: string, token: string) =>
    (
      (
        await testApp
          .http()
          .get(`/api${path}`)
          .set('Authorization', `Bearer ${token}`)
          .expect(200)
      ).body as Body<T>
    ).data;
  const save = (rounds: object[], token = manager) =>
    testApp
      .http()
      .put('/api/stock-counts/rounds')
      .set('Authorization', `Bearer ${token}`)
      .send({ rounds });
  const count = async (ingredientIds: string[], extra: object = {}) =>
    (
      (
        await testApp
          .http()
          .post('/api/stock-counts')
          .set('Authorization', `Bearer ${counter}`)
          .send({
            zoneId: kitchenId,
            items: ingredientIds.map((ingredientId) => ({
              ingredientId,
              actualQuantity: 1,
            })),
            ...extra,
          })
          .expect(201)
      ).body as Body<{ _id: string }>
    ).data._id;
  const dueRounds = async () =>
    (await get<Rounds>('/stock-counts/rounds', counter)).schedule
      .filter((row) => row.isDue)
      .map((row) => row.roundName)
      .sort();
  const saveTwoRounds = async () => {
    const response = await save([
      { name: 'ทั้งโซน', everyDays: 7, scope: 'ALL' },
      { name: 'ของแพง', everyDays: 2, scope: 'HIGH_VALUE', topCount: 2 },
    ]).expect(200);
    return (response.body as Body<CountRound[]>).data;
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    const unit = await testApp.connection
      .model<Unit>(Unit.name)
      .create({ code: 'KG', name: 'กก.', type: 'WEIGHT' });
    unitId = unit._id.toString();
    const zones = testApp.connection.model<Zone>(Zone.name);
    kitchenId = (
      await zones.create({ name: 'ครัว', code: 'KITCHEN', type: 'KITCHEN' })
    )._id.toString();
    barId = (
      await zones.create({ name: 'บาร์', code: 'BAR', type: 'OTHER' })
    )._id.toString();
    beef = await add('เนื้อ', meat, 500);
    pork = await add('หมู', meat, 150);
    salt = await add('เกลือ', dry, 10);
    rice = await add('ข้าว', dry, 30);
    await used(beef, 9000, 3);
    await used(rice, 5000, 5);
    await used(pork, 100, 5);
    // Long ago: says nothing about what matters now.
    await used(salt, 99_999, 90);
    await createUser(testApp, {
      username: 'round-manager',
      permissions: [
        'ingredients.update',
        'stockCount.read',
        'stockCount.approve',
      ],
      allZoneAccess: true,
    });
    counterId = await createUser(testApp, {
      username: 'round-counter',
      permissions: ['stockCount.read', 'stockCount.create'],
      zoneIds: [kitchenId],
    });
    manager = await login(testApp, 'round-manager');
    counter = await login(testApp, 'round-counter');
  });
  afterEach(async () => {
    await testApp.connection.collection('stockCounts').deleteMany({});
    await testApp.connection.collection('stockSettings').deleteMany({});
    await testApp.connection.collection('dailyJobs').deleteMany({});
    await testApp.connection.collection('notifications').deleteMany({});
  });
  afterAll(() => testApp.close());

  it('starts with a weekly whole-zone round, only where there is stock', async () => {
    const { rounds, schedule } = await get<Rounds>(
      '/stock-counts/rounds',
      manager,
    );
    expect(rounds).toMatchObject([{ everyDays: 7, scope: 'ALL' }]);
    // The bar never held anything, so nobody is asked to count it.
    expect(schedule.map((row) => row.zoneId)).toEqual([kitchenId]);
    expect(barId).toBeTruthy();
  });

  it('lists the items most money goes through, or chosen categories', async () => {
    const response = await save([
      { name: 'ของแพง', everyDays: 2, scope: 'HIGH_VALUE', topCount: 2 },
      {
        name: 'เนื้อสัตว์',
        everyDays: 1,
        scope: 'CATEGORIES',
        categoryIds: [meat.toString()],
      },
    ]).expect(200);
    const [value, category] = (response.body as Body<CountRound[]>).data;
    const sheet = (roundId: string) =>
      get<{ ingredientIds: string[] }>(
        `/stock-counts/sheet?zoneId=${kitchenId}&roundId=${roundId}`,
        counter,
      );
    expect((await sheet(value.id)).ingredientIds).toEqual([beef, rice]);
    expect((await sheet(category.id)).ingredientIds.sort()).toEqual(
      [beef, pork].sort(),
    );
  });

  it('keeps the small round and the whole-zone round apart', async () => {
    const [, value] = await saveTwoRounds();
    expect(await dueRounds()).toEqual(['ของแพง', 'ทั้งโซน']);
    await count([beef, rice], { roundId: value.id });
    expect(await dueRounds()).toEqual(['ทั้งโซน']);
    await count([beef, rice, pork, salt]);
    expect(await dueRounds()).toEqual([]);
  });

  it('does not take a scan of one item for a whole-zone count', async () => {
    await count([salt]);
    expect(await dueRounds()).toHaveLength(1);
  });

  it('still counts what was counted before rounds existed', async () => {
    await testApp.connection.collection('stockCounts').insertOne({
      code: 'SC-OLD',
      zoneId: new Types.ObjectId(kitchenId),
      status: 'APPROVED',
      items: [],
      countedBy: new Types.ObjectId(counterId),
      createdAt: new Date(Date.now() - 86_400_000),
    });
    expect(await dueRounds()).toEqual([]);
  });

  it('keeps a round id when it is edited, and refuses a bad round', async () => {
    const [all, value] = await saveTwoRounds();
    const response = await save([{ ...value, everyDays: 3 }]).expect(200);
    expect((response.body as Body<CountRound[]>).data).toMatchObject([
      { id: value.id, everyDays: 3 },
    ]);
    await save([{ ...all, everyDays: 0 }]).expect(400);
    await save([{ name: 'หมวด', everyDays: 1, scope: 'CATEGORIES' }]).expect(
      400,
    );
    await save([], counter).expect(403);
  });

  it('puts due rounds and unanswered recounts on the home page', async () => {
    const [, value] = await saveTwoRounds();
    const id = await count([beef, rice], { roundId: value.id });
    await testApp
      .http()
      .patch(`/api/stock-counts/${id}/reject`)
      .set('Authorization', `Bearer ${manager}`)
      .send({ reason: 'นับใหม่', recount: true })
      .expect(200);
    const home = () => get<HomeInsight>('/insights/home', counter);
    expect((await home()).counts).toMatchObject([
      { isRecount: true, countId: id },
      { isRecount: false, roundName: 'ทั้งโซน', overdueDays: null },
    ]);
    const repeated = await count([beef], { recountOf: id });
    expect((await home()).counts).toMatchObject([{ roundName: 'ทั้งโซน' }]);
    // The repeat is filed under the round it repeats.
    const stored = await testApp.connection
      .model<StockCount>(StockCount.name)
      .findById(repeated)
      .lean();
    expect(stored?.roundId?.toString()).toBe(value.id);
  });

  it('reminds whoever counts the zone, once a morning', async () => {
    const id = await count([beef, rice, pork, salt]);
    const countedAt = new Date('2026-12-14T11:00:00+07:00');
    await testApp.connection
      .collection('stockCounts')
      .updateOne(
        { _id: new Types.ObjectId(id) },
        { $set: { createdAt: countedAt } },
      );
    const digest = testApp.app.get(DailyDigestService);
    const reminders = () =>
      testApp.connection
        .model<Notification>(Notification.name)
        .find({ type: 'STOCK_COUNT_DUE' })
        .lean();
    await digest.run(new Date('2026-12-20T08:00:00+07:00'));
    expect(await reminders()).toHaveLength(0);
    await digest.run(new Date('2026-12-22T08:00:00+07:00'));
    await digest.run(new Date('2026-12-22T09:00:00+07:00'));
    const sent = await reminders();
    expect(sent.map((row) => row.userId.toString())).toEqual([counterId]);
    expect(sent[0].message).toContain('เลยกำหนด 1 วัน');
  });
});
