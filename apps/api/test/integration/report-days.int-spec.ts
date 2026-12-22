import { Types } from 'mongoose';
import { CostBreakdownService } from '../../src/reports/cost-breakdown.service';
import { OperationalReportsService } from '../../src/reports/operational-reports.service';
import { CostReportService } from '../../src/reports/services/cost-report.service';
import { createStock, type StockFixture } from './fixtures';
import { createTestApp, type TestApp } from './test-app';

/** Used at 01:00 on 11 June in Bangkok, when it is still 10 June in UTC. */
const AFTER_MIDNIGHT = new Date('2026-06-10T18:00:00.000Z');

describe('reports by Thai calendar day', () => {
  let testApp: TestApp;
  let stock: StockFixture;

  beforeAll(async () => {
    testApp = await createTestApp();
    stock = await createStock(testApp, 10);
    const movement = (createdAt: Date, totalCost: number) => ({
      ingredientId: new Types.ObjectId(stock.ingredientId),
      zoneId: new Types.ObjectId(stock.warehouseId),
      quantity: 1,
      unit: stock.unitCode,
      movementType: 'STOCK_OUT',
      referenceType: 'STOCK_OUT',
      referenceId: null,
      unitCost: totalCost,
      totalCost,
      performedBy: new Types.ObjectId(stock.userId),
      reason: 'KITCHEN_USE',
      createdAt,
    });
    await testApp.connection
      .collection('stockMovements')
      .insertMany([
        movement(AFTER_MIDNIGHT, 50),
        movement(new Date('2026-06-10T10:00:00.000Z'), 7),
        movement(new Date('2026-06-11T17:30:00.000Z'), 900),
      ]);
  });
  afterAll(() => testApp.close());

  it('puts a late-night movement on its Thai day in the cost report', async () => {
    const report = await testApp.app
      .get(CostReportService)
      .getReport('2026-06-10', '2026-06-11');
    expect(report.trend).toEqual([
      { date: '2026-06-10', cost: 7 },
      { date: '2026-06-11', cost: 50 },
    ]);
  });

  it('gives the cost report and the cost breakdown the same total', async () => {
    const report = await testApp.app
      .get(CostReportService)
      .getReport('2026-06-11', '2026-06-11');
    const breakdown = await testApp.app
      .get(CostBreakdownService)
      .getBreakdown({ dateFrom: '2026-06-11', dateTo: '2026-06-11' });
    expect(report.totalCost).toBe(50);
    expect(breakdown.total.cost).toBe(report.totalCost);
  });

  it('puts it on the same day in the ledger', async () => {
    const ledger = await testApp.app
      .get(OperationalReportsService)
      .getLedger({ dateFrom: '2026-06-10', dateTo: '2026-06-11' });
    expect(ledger.rows[0].days.map((day) => day.out)).toEqual([1, 1]);
  });
});
