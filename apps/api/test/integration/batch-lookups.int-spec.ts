import { Types } from 'mongoose';
import { IngredientsService } from '../../src/ingredients/ingredients.service';
import { Ingredient } from '../../src/ingredients/schemas/ingredient.schema';
import { StockCountsService } from '../../src/stock-counts/stock-counts.service';
import { Unit } from '../../src/units/schemas/unit.schema';
import { createStock, nextCode } from './fixtures';
import { createTestApp, type TestApp } from './test-app';

describe('looking up many ingredients at once', () => {
  let testApp: TestApp;
  let service: IngredientsService;
  let kiloItem: string;
  let bottleItem: string;
  let gram: string;
  let caseUnit: string;

  beforeAll(async () => {
    testApp = await createTestApp();
    service = testApp.app.get(IngredientsService);
    const units = testApp.connection.model<Unit>(Unit.name);
    const [kg, g, bottle, box] = await units.create([
      { code: 'KG', name: 'กก.', type: 'WEIGHT', conversionFactor: 1 },
      { code: 'G', name: 'กรัม', type: 'WEIGHT', conversionFactor: 0.001 },
      { code: 'BOTTLE', name: 'ขวด', type: 'COUNT' },
      { code: 'CASE', name: 'ลัง', type: 'COUNT' },
    ]);
    const categoryId = new Types.ObjectId();
    const [fish, beer] = await testApp.connection
      .model<Ingredient>(Ingredient.name)
      .create([
        { code: 'FISH', name: 'ปลาทู', categoryId, baseUnitId: kg._id },
        {
          code: 'BEER',
          name: 'เบียร์',
          categoryId,
          baseUnitId: bottle._id,
          unitConversions: [{ unitId: box._id, factor: 12 }],
        },
      ]);
    kiloItem = fish.id;
    bottleItem = beer.id;
    gram = g.id;
    caseUnit = box.id;
  });
  afterAll(() => testApp.close());

  it('converts a list exactly as one at a time, repeated items included', async () => {
    const items = [
      { ingredientId: bottleItem, quantity: 2.5, unitId: caseUnit },
      { ingredientId: kiloItem, quantity: 250, unitId: gram },
      { ingredientId: kiloItem, quantity: 3 },
      { ingredientId: bottleItem, quantity: 1, unitId: null },
    ];
    const oneByOne = await Promise.all(
      items.map((item) =>
        service.resolveQuantity(item.ingredientId, item.quantity, item.unitId),
      ),
    );
    const together = await service.resolveQuantities(items);
    expect(together).toEqual(oneByOne);
    expect(together.map((row) => row.baseQuantity)).toEqual([30, 0.25, 3, 1]);
  });

  it('explains a missing item, a missing unit and an impossible conversion', async () => {
    const missing = new Types.ObjectId().toString();
    await expect(
      service.resolveQuantities([
        { ingredientId: kiloItem, quantity: 1 },
        { ingredientId: missing, quantity: 1 },
      ]),
    ).rejects.toThrow('ไม่พบวัตถุดิบนี้');
    await expect(
      service.resolveQuantities([
        { ingredientId: kiloItem, quantity: 1, unitId: missing },
      ]),
    ).rejects.toThrow('ไม่พบหน่วยนับนี้');
    await expect(
      service.resolveQuantities([
        { ingredientId: kiloItem, quantity: 1, unitId: caseUnit },
      ]),
    ).rejects.toThrow('ไม่ได้ตั้งค่าการแปลงหน่วย');
  });

  it('saves a 205-item stock count with a handful of queries', async () => {
    const stock = await createStock(testApp, 0);
    const ingredients = await testApp.connection
      .model<Ingredient>(Ingredient.name)
      .insertMany(
        Array.from({ length: 205 }, () => ({
          code: nextCode('MANY'),
          name: nextCode('ของ'),
          categoryId: new Types.ObjectId(),
          baseUnitId: new Types.ObjectId(),
        })),
      );
    const unit = await testApp.connection.model<Unit>(Unit.name).findOne();
    await testApp.connection
      .model(Ingredient.name)
      .updateMany(
        { _id: { $in: ingredients.map((row) => row._id) } },
        { baseUnitId: unit?._id },
      );
    const queries: string[] = [];
    testApp.connection.set(
      'debug',
      (collection: string, method: string) =>
        void queries.push(`${collection}.${method}`),
    );
    await testApp.app.get(StockCountsService).create(
      {
        zoneId: stock.kitchenId,
        items: ingredients.map((row) => ({
          ingredientId: row._id.toString(),
          actualQuantity: 1,
        })),
      },
      stock.userId,
    );
    testApp.connection.set('debug', false);
    const lookups = queries.filter((query) =>
      /^(ingredients|units|zoneStocks)\./.test(query),
    );
    expect(lookups.length).toBeGreaterThan(0);
    expect(lookups.length).toBeLessThanOrEqual(5);
  });
});
