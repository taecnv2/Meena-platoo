import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { Ingredient } from '../ingredients/schemas/ingredient.schema';
import { Requisition } from '../requisitions/schemas/requisition.schema';
import { ZoneStock } from '../inventory/schemas/zone-stock.schema';
import { Transfer } from '../transfers/schemas/transfer.schema';
import { StockCount } from '../stock-counts/schemas/stock-count.schema';
import { StockMovement } from '../stock-movements/schemas/stock-movement.schema';
import { Waste } from '../waste/schemas/waste.schema';
import { PurchaseOrder } from '../purchasing/schemas/purchase-order.schema';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  let service: DashboardService;
  let zoneStockModel: { aggregate: jest.Mock };
  let ingredientModel: { aggregate: jest.Mock };
  let requisitionModel: { countDocuments: jest.Mock; aggregate: jest.Mock };
  let transferModel: { countDocuments: jest.Mock };
  let stockCountModel: { aggregate: jest.Mock; countDocuments: jest.Mock };
  let stockMovementModel: { aggregate: jest.Mock };
  let wasteModel: { countDocuments: jest.Mock };
  let purchaseOrderModel: { countDocuments: jest.Mock };

  beforeEach(async () => {
    zoneStockModel = {
      aggregate: jest.fn().mockResolvedValue([{ totalValue: 0 }]),
    };
    ingredientModel = { aggregate: jest.fn().mockResolvedValue([]) };
    requisitionModel = {
      countDocuments: jest.fn().mockResolvedValue(0),
      aggregate: jest.fn().mockResolvedValue([]),
    };
    transferModel = { countDocuments: jest.fn().mockResolvedValue(0) };
    stockCountModel = {
      aggregate: jest.fn().mockResolvedValue([]),
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    stockMovementModel = { aggregate: jest.fn().mockResolvedValue([]) };
    wasteModel = { countDocuments: jest.fn().mockResolvedValue(0) };
    purchaseOrderModel = { countDocuments: jest.fn().mockResolvedValue(0) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: getModelToken(ZoneStock.name), useValue: zoneStockModel },
        { provide: getModelToken(Ingredient.name), useValue: ingredientModel },
        {
          provide: getModelToken(Requisition.name),
          useValue: requisitionModel,
        },
        { provide: getModelToken(Transfer.name), useValue: transferModel },
        { provide: getModelToken(StockCount.name), useValue: stockCountModel },
        {
          provide: getModelToken(StockMovement.name),
          useValue: stockMovementModel,
        },
        { provide: getModelToken(Waste.name), useValue: wasteModel },
        {
          provide: getModelToken(PurchaseOrder.name),
          useValue: purchaseOrderModel,
        },
      ],
    }).compile();

    service = module.get(DashboardService);
  });

  it('counts what waits for approval with four counts and nothing else', async () => {
    requisitionModel.countDocuments.mockResolvedValue(3);
    purchaseOrderModel.countDocuments.mockResolvedValue(2);
    wasteModel.countDocuments.mockResolvedValue(1);
    stockCountModel.countDocuments.mockResolvedValue(4);

    const pending = await service.getPending();

    expect(pending).toEqual({
      requisitions: 3,
      purchaseOrders: 2,
      waste: 1,
      stockCounts: 4,
    });
    for (const model of [
      requisitionModel,
      purchaseOrderModel,
      wasteModel,
      stockCountModel,
    ]) {
      expect(model.countDocuments).toHaveBeenCalledTimes(1);
    }
    expect(stockMovementModel.aggregate).not.toHaveBeenCalled();
    const summary = await service.getOwnerSummary();
    expect(summary.operations.pending).toEqual(pending);
  });

  it('counts low/out-of-stock ingredients at the <=0 and <=minimumStock boundaries', async () => {
    zoneStockModel.aggregate.mockResolvedValueOnce([{ totalValue: 1000 }]);
    ingredientModel.aggregate.mockResolvedValueOnce([
      { minimumStock: 5, totalQuantity: 0 }, // out of stock
      { minimumStock: 5, totalQuantity: 5 }, // low stock (at the boundary)
      { minimumStock: 5, totalQuantity: 10 }, // normal
    ]);

    const summary = await service.getOwnerSummary();

    expect(summary.inventory).toEqual({
      stockValue: 1000,
      lowStockCount: 1,
      outOfStockCount: 1,
    });
  });

  it('returns a null topRequestingZone when there is no requisition activity in range', async () => {
    requisitionModel.aggregate.mockResolvedValueOnce([]);

    const summary = await service.getOwnerSummary();

    expect(summary.requisition.topRequestingZone).toBeNull();
  });

  it('maps the top requesting zone from the aggregate result', async () => {
    const zoneId = new Types.ObjectId().toString();
    requisitionModel.aggregate.mockResolvedValueOnce([
      { zoneId, zoneName: 'Kitchen', count: 4 },
    ]);

    const summary = await service.getOwnerSummary();

    expect(summary.requisition.topRequestingZone).toEqual({
      zoneId,
      zoneName: 'Kitchen',
      count: 4,
    });
  });

  it('sums pendingApprovals across requisitions, purchase orders, and waste', async () => {
    requisitionModel.countDocuments.mockImplementation(
      (filter?: Record<string, unknown>) =>
        Promise.resolve(filter?.status === 'PENDING' ? 3 : 0),
    );
    purchaseOrderModel.countDocuments.mockResolvedValueOnce(2);
    wasteModel.countDocuments.mockResolvedValueOnce(1);

    const summary = await service.getOwnerSummary();

    expect(summary.operations.pendingApprovals).toBe(6);
  });

  it('breaks pending work down by document type, including stock counts', async () => {
    requisitionModel.countDocuments.mockImplementation(
      (filter?: Record<string, unknown>) =>
        Promise.resolve(filter?.status === 'PENDING' ? 3 : 0),
    );
    purchaseOrderModel.countDocuments.mockResolvedValueOnce(2);
    wasteModel.countDocuments.mockResolvedValueOnce(1);
    stockCountModel.countDocuments.mockResolvedValueOnce(4);

    const summary = await service.getOwnerSummary();

    expect(summary.operations.pending).toEqual({
      requisitions: 3,
      purchaseOrders: 2,
      waste: 1,
      stockCounts: 4,
    });
    expect(stockCountModel.countDocuments).toHaveBeenCalledWith({
      status: 'PENDING_APPROVAL',
    });
  });

  describe('getInsights', () => {
    it('zero-fills the trend, rounds zone values and ranks low stock', async () => {
      stockMovementModel.aggregate
        .mockResolvedValueOnce([]) // trend rows
        .mockResolvedValueOnce([{ id: 'm1' }]); // recent movements
      zoneStockModel.aggregate.mockResolvedValueOnce([
        {
          zoneId: 'z1',
          zoneName: 'คลังกลาง',
          zoneType: 'STORAGE',
          value: 10.005,
          itemCount: 2,
        },
      ]);
      ingredientModel.aggregate.mockResolvedValueOnce([
        {
          ingredientId: 'a',
          code: 'A',
          name: 'กะปิ',
          unitName: 'กก.',
          totalQuantity: 1,
          minimumStock: 2,
        },
        {
          ingredientId: 'b',
          code: 'B',
          name: 'น้ำปลา',
          unitName: 'ขวด',
          totalQuantity: 0,
          minimumStock: 12,
        },
      ]);

      const insights = await service.getInsights(3);

      expect(insights.days).toBe(7); // clamped to the minimum
      expect(insights.trend).toHaveLength(7);
      expect(insights.trend.every((p) => p.inValue === 0)).toBe(true);
      expect(insights.stockByZone[0].value).toBe(10.01);
      expect(insights.lowStockItems.map((i) => i.code)).toEqual(['B', 'A']);
      expect(insights.recentMovements).toEqual([{ id: 'm1' }]);
    });
  });

  it('reports a 100% purchasing changePercent when last month had zero spend', async () => {
    stockMovementModel.aggregate
      .mockResolvedValueOnce([{ total: 50 }]) // purchasing: today
      .mockResolvedValueOnce([{ total: 500 }]) // purchasing: thisMonth
      .mockResolvedValueOnce([]); // purchasing: lastMonthElapsed -> 0

    const summary = await service.getOwnerSummary();

    expect(summary.purchasing).toEqual({
      today: 50,
      thisMonth: 500,
      changePercent: 100,
    });
  });

  it('reports a 0% waste changePercent when both periods had zero waste cost', async () => {
    const summary = await service.getOwnerSummary();

    expect(summary.waste).toEqual({ today: 0, thisMonth: 0, changePercent: 0 });
  });

  it('maps stock count status aggregate rows into a status->count record', async () => {
    stockCountModel.aggregate.mockResolvedValueOnce([
      { _id: 'PENDING_APPROVAL', count: 2 },
      { _id: 'APPROVED', count: 5 },
    ]);

    const summary = await service.getOwnerSummary();

    expect(summary.operations.stockCountStatus).toEqual({
      PENDING_APPROVAL: 2,
      APPROVED: 5,
    });
  });
});
