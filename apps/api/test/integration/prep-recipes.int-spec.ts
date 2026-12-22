import { Types } from 'mongoose';
import { Ingredient } from '../../src/ingredients/schemas/ingredient.schema';
import { ZoneStock } from '../../src/inventory/schemas/zone-stock.schema';
import type { PrepRecipeView } from '../../src/production/prep-recipes.service';
import type { ProductionBatch } from '../../src/production/schemas/production-batch.schema';
import { Unit } from '../../src/units/schemas/unit.schema';
import { Zone } from '../../src/zones/schemas/zone.schema';
import { countMovements, nextCode, stockOf } from './fixtures';
import { createTestApp, createUser, login, type TestApp } from './test-app';

type Body<T> = { data: T; message?: string };

describe('prep recipes', () => {
  let testApp: TestApp;
  let owner: string;
  let cook: string;
  let kitchenId: string;
  let barId: string;
  let kg: string;
  let gram: string;
  let chilli: string;
  let sugar: string;

  const addIngredient = async (
    name: string,
    defaultCost: number,
    quantity = 0,
  ) => {
    const row = await testApp.connection
      .model<Ingredient>(Ingredient.name)
      .create({
        code: nextCode('PREP'),
        name,
        categoryId: new Types.ObjectId(),
        baseUnitId: kg,
        defaultCost,
      });
    if (quantity > 0) {
      await testApp.connection
        .model<ZoneStock>(ZoneStock.name)
        .create({ ingredientId: row._id, zoneId: kitchenId, quantity });
    }
    return row._id.toString();
  };
  const costOf = async (id: string) =>
    (
      await testApp.connection
        .model<Ingredient>(Ingredient.name)
        .findById(id)
        .lean()
    )?.defaultCost;
  const send = (
    method: 'post' | 'patch',
    path: string,
    token: string,
    body: object,
  ) =>
    testApp
      .http()
      [method](`/api${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const get = (path: string, token: string) =>
    testApp.http().get(`/api${path}`).set('Authorization', `Bearer ${token}`);

  /** 1 kg chilli (100) + 500 g sugar (40 a kilo) = 120 baht for 2 kg of sauce. */
  const recipeOf = (ingredientId: string) => ({
    ingredientId,
    yieldQuantity: 2,
    yieldUnitId: kg,
    lines: [
      { ingredientId: chilli, quantity: 1, unitId: kg },
      { ingredientId: sugar, quantity: 500, unitId: gram },
    ],
  });
  const newRecipe = async (ingredientId: string) => {
    const response = await send(
      'post',
      '/prep-recipes',
      owner,
      recipeOf(ingredientId),
    ).expect(201);
    return (response.body as Body<PrepRecipeView>).data;
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    const units = testApp.connection.model<Unit>(Unit.name);
    kg = (
      await units.create({
        code: 'KG',
        name: 'กก.',
        type: 'WEIGHT',
        conversionFactor: 1,
      })
    )._id.toString();
    gram = (
      await units.create({
        code: 'G',
        name: 'กรัม',
        type: 'WEIGHT',
        conversionFactor: 0.001,
      })
    )._id.toString();
    const zones = testApp.connection.model<Zone>(Zone.name);
    kitchenId = (
      await zones.create({ name: 'ครัว', code: 'KITCHEN', type: 'KITCHEN' })
    )._id.toString();
    barId = (
      await zones.create({ name: 'บาร์', code: 'BAR', type: 'OTHER' })
    )._id.toString();
    chilli = await addIngredient('พริก', 100, 10);
    sugar = await addIngredient('น้ำตาล', 40, 10);
    await createUser(testApp, {
      username: 'prep-owner',
      permissions: ['recipes.read', 'recipes.update'],
    });
    await createUser(testApp, {
      username: 'prep-cook',
      permissions: ['production.read', 'production.create'],
      zoneIds: [kitchenId],
    });
    owner = await login(testApp, 'prep-owner');
    cook = await login(testApp, 'prep-cook');
  });
  afterAll(() => testApp.close());

  it('costs a recipe and prices the result until the first batch is made', async () => {
    const sauce = await addIngredient('น้ำจิ้ม A', 0);
    const recipe = await newRecipe(sauce);
    expect(recipe).toMatchObject({
      cost: 120,
      costPerUnit: 60,
      isCostIncomplete: false,
    });
    expect(await costOf(sauce)).toBe(60);
  });

  it('leaves a price that is already known alone', async () => {
    const sauce = await addIngredient('น้ำจิ้ม B', 75);
    await newRecipe(sauce);
    expect(await costOf(sauce)).toBe(75);
  });

  it('allows one recipe per result, and never the result in its own recipe', async () => {
    const sauce = await addIngredient('น้ำจิ้ม C', 0);
    await newRecipe(sauce);
    await send('post', '/prep-recipes', owner, recipeOf(sauce)).expect(409);
    const other = await addIngredient('น้ำจิ้ม D', 0);
    await send('post', '/prep-recipes', owner, {
      ...recipeOf(other),
      lines: [{ ingredientId: other, quantity: 1, unitId: kg }],
    }).expect(400);
  });

  it('takes every ingredient out, puts the result in and averages its cost', async () => {
    const sauce = await addIngredient('น้ำจิ้ม E', 90, 4);
    const recipe = await newRecipe(sauce);
    const chilliBefore = await stockOf(testApp, chilli, kitchenId);
    const response = await send('post', '/production/prep', cook, {
      zoneId: kitchenId,
      prepRecipeId: recipe._id,
      batches: 2,
      lines: [
        // 0.2 kg more than the recipe's 2 kg.
        { ingredientId: chilli, quantity: 2.2, unitId: kg },
        { ingredientId: sugar, quantity: 1000, unitId: gram },
      ],
      outputQuantity: 4,
      outputUnitId: kg,
    }).expect(201);
    const batch = (response.body as Body<ProductionBatch>).data;
    expect(batch.totalCost).toBe(260);
    expect(batch.inputs).toMatchObject([
      { quantity: 2.2, expectedQuantity: 2 },
      { quantity: 1, expectedQuantity: 1 },
    ]);
    expect(batch.outputs).toMatchObject([
      { quantity: 4, expectedQuantity: 4, unitCost: 65 },
    ]);
    expect(await stockOf(testApp, chilli, kitchenId)).toBeCloseTo(
      chilliBefore - 2.2,
    );
    expect(await stockOf(testApp, sauce, kitchenId)).toBe(8);
    // 4 kg at 90 and 4 kg at 65.
    expect(await costOf(sauce)).toBe(77.5);

    const list = await get(`/production?ingredientId=${sugar}`, cook).expect(
      200,
    );
    expect((list.body as Body<ProductionBatch[]>).data).toHaveLength(1);
  });

  it('names what is short and moves nothing', async () => {
    const sauce = await addIngredient('น้ำจิ้ม F', 0);
    const recipe = await newRecipe(sauce);
    const scarce = await addIngredient('มะขาม', 10, 1);
    const response = await send('post', '/production/prep', cook, {
      zoneId: kitchenId,
      prepRecipeId: recipe._id,
      batches: 1,
      lines: [
        { ingredientId: chilli, quantity: 1, unitId: kg },
        { ingredientId: scarce, quantity: 5, unitId: kg },
      ],
      outputQuantity: 2,
      outputUnitId: kg,
    }).expect(400);
    expect(JSON.stringify(response.body)).toContain('มะขาม');
    expect(JSON.stringify(response.body)).not.toContain('พริก');
    expect(await countMovements(testApp, sauce, 'PRODUCTION_IN')).toBe(0);
  });

  it('gives cooks the recipes in use, but not other zones or editing', async () => {
    const sauce = await addIngredient('น้ำจิ้ม G', 0);
    const recipe = await newRecipe(sauce);
    await send('patch', `/prep-recipes/${recipe._id}`, owner, {
      ...recipeOf(sauce),
      status: 'INACTIVE',
    }).expect(200);
    const response = await get('/production/recipes', cook).expect(200);
    const ids = (response.body as Body<PrepRecipeView[]>).data.map(
      (row) => row.ingredientId,
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).not.toContain(sauce);

    const batch = {
      prepRecipeId: recipe._id,
      batches: 1,
      lines: [{ ingredientId: chilli, quantity: 1, unitId: kg }],
      outputQuantity: 2,
      outputUnitId: kg,
    };
    await send('post', '/production/prep', cook, {
      ...batch,
      zoneId: barId,
    }).expect(403);
    await send('post', '/production/prep', cook, {
      ...batch,
      zoneId: kitchenId,
    }).expect(400);
    await send('post', '/prep-recipes', cook, recipeOf(sauce)).expect(403);
  });

  it('still reads batches from before prep recipes', async () => {
    const raw = new Types.ObjectId();
    const line = {
      ingredientId: raw,
      quantity: 1,
      unit: 'KG',
      inputQuantity: 1,
      inputUnit: 'KG',
      portionWeight: null,
      unitCost: 1,
      totalCost: 1,
    };
    await testApp.connection.collection('productionBatches').insertOne({
      code: 'PRD-OLD',
      zoneId: new Types.ObjectId(kitchenId),
      input: line,
      outputs: [{ ...line, ingredientId: new Types.ObjectId() }],
      totalCost: 1,
      performedBy: new Types.ObjectId(),
      createdAt: new Date(),
    });
    const response = await get(
      `/production?ingredientId=${raw.toString()}`,
      cook,
    ).expect(200);
    expect((response.body as Body<ProductionBatch[]>).data).toMatchObject([
      { code: 'PRD-OLD', inputs: [{ ingredientId: raw.toString() }] },
    ]);
  });
});
