/**
 * Times the heaviest read paths on a synthetic year of data in a throwaway in-memory MongoDB.
 * Never touches a real database. Usage: npm run bench [-- <movements>]   (default 200000)
 */
import { NestFactory } from '@nestjs/core';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import { performance } from 'node:perf_hooks';
import { startReplSet, useTestEnvironment } from '../test/integration/mongo';

const MOVEMENTS = Number(process.argv[2] ?? 200_000);
const INGREDIENTS = 205;
const ZONES = 6;
const RUNS = 15;
const DAY_MS = 86_400_000;
const TYPES = ['STOCK_IN', 'STOCK_OUT', 'TRANSFER_OUT', 'TRANSFER_IN', 'WASTE'];

async function seed(connection: Connection): Promise<Types.ObjectId[]> {
  const id = () => new Types.ObjectId();
  const now = Date.now();
  const unitId = id();
  const categoryId = id();
  const userId = id();
  const zones = Array.from({ length: ZONES }, (_, i) => ({
    _id: id(),
    name: `Zone ${i}`,
    code: `Z${i}`,
    type: 'STORAGE',
    status: 'ACTIVE',
  }));
  const ingredients = Array.from({ length: INGREDIENTS }, (_, i) => ({
    _id: id(),
    code: `I${i}`,
    name: `Ingredient ${i}`,
    categoryId,
    baseUnitId: unitId,
    minimumStock: 5,
    defaultCost: 10 + i,
    unitConversions: [],
    status: 'ACTIVE',
  }));
  await connection
    .collection('units')
    .insertOne({ _id: unitId, code: 'KG', name: 'กก.', type: 'WEIGHT' });
  await connection.collection('zones').insertMany(zones);
  await connection.collection('ingredients').insertMany(ingredients);
  await connection.collection('zoneStocks').insertMany(
    ingredients.flatMap((ingredient) =>
      zones.map((zone) => ({
        ingredientId: ingredient._id,
        zoneId: zone._id,
        quantity: 20,
      })),
    ),
  );
  for (let start = 0; start < MOVEMENTS; start += 10_000) {
    const size = Math.min(10_000, MOVEMENTS - start);
    await connection.collection('stockMovements').insertMany(
      Array.from({ length: size }, (_, offset) => {
        const n = start + offset;
        const cost = 10 + (n % 40);
        return {
          ingredientId: ingredients[(n * 7) % INGREDIENTS]._id,
          zoneId: zones[(n * 5) % ZONES]._id,
          quantity: 1 + (n % 5),
          unit: 'KG',
          movementType: TYPES[n % TYPES.length],
          referenceType: 'STOCK_IN',
          referenceId: null,
          unitCost: cost,
          totalCost: cost * (1 + (n % 5)),
          performedBy: userId,
          supplierId: null,
          createdAt: new Date(now - (1 - n / MOVEMENTS) * 365 * DAY_MS),
        };
      }),
    );
  }
  return ingredients.map((ingredient) => ingredient._id);
}

async function main(): Promise<void> {
  const mongo = await startReplSet();
  try {
    useTestEnvironment(mongo.getUri('bench'));
    // Loaded only now: ConfigModule reads the environment while the module file loads.
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AppModule } =
      require('../src/app.module') as typeof import('../src/app.module');
    const { StockOverviewService } =
      require('../src/inventory/stock-overview.service') as typeof import('../src/inventory/stock-overview.service');
    const { DashboardService } =
      require('../src/dashboard/dashboard.service') as typeof import('../src/dashboard/dashboard.service');
    const { OperationalReportsService } =
      require('../src/reports/operational-reports.service') as typeof import('../src/reports/operational-reports.service');
    const { StockMovementsService } =
      require('../src/stock-movements/stock-movements.service') as typeof import('../src/stock-movements/stock-movements.service');
    const { IngredientInsightService } =
      require('../src/insights/ingredient-insight.service') as typeof import('../src/insights/ingredient-insight.service');
    const { UsageForecastService } =
      require('../src/inventory/usage-forecast.service') as typeof import('../src/inventory/usage-forecast.service');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const app = await NestFactory.createApplicationContext(AppModule, {
      logger: ['error'],
    });
    const connection = app.get<Connection>(getConnectionToken());
    await Promise.all(
      Object.values(connection.models).map((model) => model.init()),
    );
    const [ingredientId] = await seed(connection);
    const strict = { strict: false };
    const overview = app.get(StockOverviewService, strict);
    const dashboard = app.get(DashboardService, strict);
    const reports = app.get(OperationalReportsService, strict);
    const movements = app.get(StockMovementsService, strict);
    const insight = app.get(IngredientInsightService, strict);
    const forecast = app.get(UsageForecastService, strict);
    const owner = {
      id: new Types.ObjectId().toString(),
      isSuperScope: true,
      zoneIds: [],
      permissions: [],
    };
    const day = (ago: number) =>
      new Date(Date.now() - ago * DAY_MS).toISOString().slice(0, 10);
    const cases: Array<[string, () => Promise<unknown>]> = [
      ['inventory overview', () => overview.getOverview()],
      [
        'ingredient page',
        () =>
          insight.get(
            ingredientId.toString(),
            owner as unknown as Parameters<typeof insight.get>[1],
          ),
      ],
      ['dashboard owner', () => dashboard.getOwnerSummary()],
      ['dashboard insights', () => dashboard.getInsights(30)],
      [
        'ledger 30 days',
        () => reports.getLedger({ dateFrom: day(30), dateTo: day(1) }),
      ],
      ['weekday patterns', () => forecast.getPatterns()],
      ['movement list', () => movements.findAll({})],
    ];

    const rows: Array<Record<string, string | number>> = [];
    for (const [name, run] of cases) {
      await run();
      const times: number[] = [];
      for (let i = 0; i < RUNS; i += 1) {
        const startedAt = performance.now();
        await run();
        times.push(performance.now() - startedAt);
      }
      times.sort((a, b) => a - b);
      // One more run under the profiler counts what MongoDB really read.
      const db = connection.db!;
      await db.command({ profile: 2 });
      await run();
      await db.command({ profile: 0 });
      const profiled = await db
        .collection('system.profile')
        .find({ ns: { $ne: `${db.databaseName}.system.profile` } })
        .toArray();
      await db.collection('system.profile').drop();
      const sum = (field: string) =>
        profiled.reduce((total, op) => total + Number(op[field] ?? 0), 0);
      rows.push({
        read: name,
        'p50 ms': Math.round(times[Math.floor(RUNS / 2)]),
        'p95 ms': Math.round(times[Math.floor(RUNS * 0.95)]),
        queries: profiled.filter((op) => op.op !== 'getmore').length,
        docs: sum('docsExamined'),
        keys: sum('keysExamined'),
      });
    }
    console.log(`${MOVEMENTS} movements, ${RUNS} runs each`);
    console.table(rows);
    await app.close();
  } finally {
    await mongo.stop();
  }
}

void main();
