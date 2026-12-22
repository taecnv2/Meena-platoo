import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  BUSINESS_TIME_ZONE,
  businessDate,
  firstOfMonth,
  startOfBusinessDate,
} from '../common/utils/business-date.util';
import { buildDateRangeQuery } from '../common/utils/date-range.util';
import {
  buildDailyTrend,
  clampInsightDays,
  lastNDays,
  rankLowStock,
  round2 as roundInsight,
  TREND_CANCEL_TYPES,
  TREND_IN_TYPES,
  TREND_OUT_TYPES,
  TREND_WASTE_TYPES,
  type LowStockItem,
  type LowStockLevel,
  type TrendPoint,
  type TrendRow,
} from './dashboard-insights.util';
import {
  Ingredient,
  IngredientDocument,
} from '../ingredients/schemas/ingredient.schema';
import {
  Requisition,
  RequisitionDocument,
} from '../requisitions/schemas/requisition.schema';
import {
  ZoneStock,
  ZoneStockDocument,
} from '../inventory/schemas/zone-stock.schema';
import {
  Transfer,
  TransferDocument,
} from '../transfers/schemas/transfer.schema';
import {
  StockCount,
  StockCountDocument,
} from '../stock-counts/schemas/stock-count.schema';
import {
  StockMovement,
  StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import { Waste, WasteDocument } from '../waste/schemas/waste.schema';
import {
  PurchaseOrder,
  PurchaseOrderDocument,
} from '../purchasing/schemas/purchase-order.schema';

/** Documents waiting for approval, by type. */
export interface PendingApprovals {
  requisitions: number;
  purchaseOrders: number;
  waste: number;
  stockCounts: number;
}

export interface DashboardSummary {
  inventory: {
    stockValue: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
  purchasing: {
    today: number;
    thisMonth: number;
    changePercent: number;
  };
  requisition: {
    today: number;
    thisMonth: number;
    requestsInRange: number;
    pendingRequests: number;
    topRequestingZone: {
      zoneId: string;
      zoneName: string;
      count: number;
    } | null;
  };
  waste: {
    today: number;
    thisMonth: number;
    changePercent: number;
  };
  operations: {
    pendingApprovals: number;
    pendingTransfers: number;
    pending: PendingApprovals;
    stockCountStatus: Record<string, number>;
  };
}

export interface DashboardInsights {
  days: number;
  generatedAt: string;
  trend: TrendPoint[];
  stockByZone: Array<{
    zoneId: string;
    zoneName: string;
    zoneType: string;
    value: number;
    itemCount: number;
  }>;
  lowStockItems: LowStockItem[];
  recentMovements: Array<{
    id: string;
    createdAt: Date;
    movementType: string;
    ingredientName: string;
    zoneName: string;
    quantity: number;
    unit: string;
    unitName: string;
    totalCost: number;
    performedByName: string;
  }>;
}

const LOW_STOCK_LIMIT = 8;
const RECENT_MOVEMENTS_LIMIT = 8;

@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(ZoneStock.name)
    private readonly zoneStockModel: Model<ZoneStockDocument>,
    @InjectModel(Ingredient.name)
    private readonly ingredientModel: Model<IngredientDocument>,
    @InjectModel(Requisition.name)
    private readonly requisitionModel: Model<RequisitionDocument>,
    @InjectModel(Transfer.name)
    private readonly transferModel: Model<TransferDocument>,
    @InjectModel(StockCount.name)
    private readonly stockCountModel: Model<StockCountDocument>,
    @InjectModel(StockMovement.name)
    private readonly stockMovementModel: Model<StockMovementDocument>,
    @InjectModel(Waste.name)
    private readonly wasteModel: Model<WasteDocument>,
    @InjectModel(PurchaseOrder.name)
    private readonly purchaseOrderModel: Model<PurchaseOrderDocument>,
  ) {}

  async getOwnerSummary(
    dateFrom?: string,
    dateTo?: string,
  ): Promise<DashboardSummary> {
    const now = new Date();
    const defaultFrom = startOfBusinessDate(firstOfMonth(businessDate(now)));
    const range = buildDateRangeQuery(dateFrom, dateTo) ?? {
      $gte: defaultFrom,
      $lte: now,
    };

    const [
      inventory,
      requestsInRange,
      requestsToday,
      requestsThisMonth,
      pending,
      topZone,
      pendingTransfers,
      stockCountStatus,
      purchasing,
      waste,
    ] = await Promise.all([
      this.getInventorySummary(),
      this.requisitionModel.countDocuments({ createdAt: range }),
      this.requisitionModel.countDocuments({ createdAt: this.todayRange(now) }),
      this.requisitionModel.countDocuments({
        createdAt: { $gte: defaultFrom, $lte: now },
      }),
      this.getPending(),
      this.getTopRequestingZone(range),
      this.transferModel.countDocuments({ status: 'PENDING' }),
      this.getStockCountStatus(range),
      this.getPurchasingSummary(now, defaultFrom),
      this.getWasteSummary(now, defaultFrom),
    ]);

    return {
      inventory,
      purchasing,
      requisition: {
        today: requestsToday,
        thisMonth: requestsThisMonth,
        requestsInRange,
        pendingRequests: pending.requisitions,
        topRequestingZone: topZone,
      },
      waste,
      operations: {
        pendingApprovals:
          pending.requisitions + pending.purchaseOrders + pending.waste,
        pendingTransfers,
        pending,
        stockCountStatus,
      },
    };
  }

  /** The badges in the menu, which every page asks for every minute. */
  async getPending(): Promise<PendingApprovals> {
    const [requisitions, purchaseOrders, waste, stockCounts] =
      await Promise.all([
        this.requisitionModel.countDocuments({ status: 'PENDING' }),
        this.purchaseOrderModel.countDocuments({ status: 'PENDING' }),
        this.wasteModel.countDocuments({ status: 'PENDING_APPROVAL' }),
        this.stockCountModel.countDocuments({ status: 'PENDING_APPROVAL' }),
      ]);
    return { requisitions, purchaseOrders, waste, stockCounts };
  }

  /**
   * Chart data for the dashboard: daily in/out/waste value over the last `days` days
   * (transfers are internal and excluded), stock value per zone, the most urgent low-stock
   * items and the latest movements.
   */
  async getInsights(daysInput?: number): Promise<DashboardInsights> {
    const now = new Date();
    const days = clampInsightDays(daysInput);
    const dates = lastNDays(now, days);
    const from = startOfBusinessDate(dates[0]);

    const [trendRows, stockByZone, levels, recentMovements] = await Promise.all(
      [
        this.stockMovementModel.aggregate<TrendRow>([
          {
            $match: {
              createdAt: { $gte: from, $lte: now },
              movementType: {
                $in: [
                  ...TREND_IN_TYPES,
                  ...TREND_OUT_TYPES,
                  ...TREND_CANCEL_TYPES,
                  ...TREND_WASTE_TYPES,
                ],
              },
            },
          },
          {
            $group: {
              _id: {
                day: {
                  $dateToString: {
                    format: '%Y-%m-%d',
                    date: '$createdAt',
                    timezone: BUSINESS_TIME_ZONE,
                  },
                },
                movementType: '$movementType',
              },
              totalCost: { $sum: '$totalCost' },
              count: { $sum: 1 },
            },
          },
          {
            $project: {
              _id: 0,
              day: '$_id.day',
              movementType: '$_id.movementType',
              totalCost: 1,
              count: 1,
            },
          },
        ]),
        this.zoneStockModel.aggregate<DashboardInsights['stockByZone'][number]>(
          [
            { $match: { quantity: { $gt: 0 } } },
            {
              $lookup: {
                from: 'ingredients',
                localField: 'ingredientId',
                foreignField: '_id',
                as: 'ingredient',
              },
            },
            { $unwind: '$ingredient' },
            {
              $group: {
                _id: '$zoneId',
                value: {
                  $sum: { $multiply: ['$quantity', '$ingredient.defaultCost'] },
                },
                itemCount: { $sum: 1 },
              },
            },
            {
              $lookup: {
                from: 'zones',
                localField: '_id',
                foreignField: '_id',
                as: 'zone',
              },
            },
            { $unwind: '$zone' },
            {
              $project: {
                _id: 0,
                zoneId: { $toString: '$_id' },
                zoneName: '$zone.name',
                zoneType: '$zone.type',
                value: 1,
                itemCount: 1,
              },
            },
            { $sort: { value: -1 } },
          ],
        ),
        this.ingredientModel.aggregate<LowStockLevel>([
          { $match: { status: 'ACTIVE', minimumStock: { $gt: 0 } } },
          {
            $lookup: {
              from: 'zoneStocks',
              localField: '_id',
              foreignField: 'ingredientId',
              as: 'stocks',
            },
          },
          {
            $project: {
              code: 1,
              name: 1,
              baseUnitId: 1,
              minimumStock: 1,
              totalQuantity: { $sum: '$stocks.quantity' },
            },
          },
          { $match: { $expr: { $lte: ['$totalQuantity', '$minimumStock'] } } },
          {
            $lookup: {
              from: 'units',
              localField: 'baseUnitId',
              foreignField: '_id',
              as: 'unit',
            },
          },
          {
            $project: {
              _id: 0,
              ingredientId: { $toString: '$_id' },
              code: 1,
              name: 1,
              unitName: { $ifNull: [{ $arrayElemAt: ['$unit.name', 0] }, ''] },
              minimumStock: 1,
              totalQuantity: 1,
            },
          },
        ]),
        this.stockMovementModel.aggregate<
          DashboardInsights['recentMovements'][number]
        >([
          { $sort: { createdAt: -1 } },
          { $limit: RECENT_MOVEMENTS_LIMIT },
          {
            $lookup: {
              from: 'ingredients',
              localField: 'ingredientId',
              foreignField: '_id',
              as: 'ingredient',
            },
          },
          {
            $lookup: {
              from: 'zones',
              localField: 'zoneId',
              foreignField: '_id',
              as: 'zone',
            },
          },
          {
            // Movements store the unit code; show the Thai name instead.
            $lookup: {
              from: 'units',
              localField: 'unit',
              foreignField: 'code',
              as: 'unitDoc',
            },
          },
          {
            $lookup: {
              from: 'users',
              localField: 'performedBy',
              foreignField: '_id',
              as: 'user',
            },
          },
          {
            $project: {
              _id: 0,
              id: { $toString: '$_id' },
              createdAt: 1,
              movementType: 1,
              quantity: 1,
              unit: 1,
              unitName: {
                $ifNull: [{ $arrayElemAt: ['$unitDoc.name', 0] }, '$unit'],
              },
              totalCost: 1,
              ingredientName: {
                $ifNull: [{ $arrayElemAt: ['$ingredient.name', 0] }, '-'],
              },
              zoneName: { $ifNull: [{ $arrayElemAt: ['$zone.name', 0] }, '-'] },
              performedByName: {
                $ifNull: [{ $arrayElemAt: ['$user.name', 0] }, '-'],
              },
            },
          },
        ]),
      ],
    );

    return {
      days,
      generatedAt: now.toISOString(),
      trend: buildDailyTrend(dates, trendRows),
      stockByZone: stockByZone.map((zone) => ({
        ...zone,
        value: roundInsight(zone.value),
      })),
      lowStockItems: rankLowStock(levels, LOW_STOCK_LIMIT),
      recentMovements,
    };
  }

  private async getInventorySummary(): Promise<DashboardSummary['inventory']> {
    const [valueResult, stockLevels] = await Promise.all([
      this.zoneStockModel.aggregate<{ totalValue: number }>([
        {
          $lookup: {
            from: 'ingredients',
            localField: 'ingredientId',
            foreignField: '_id',
            as: 'ingredient',
          },
        },
        { $unwind: '$ingredient' },
        {
          $group: {
            _id: null,
            totalValue: {
              $sum: { $multiply: ['$quantity', '$ingredient.defaultCost'] },
            },
          },
        },
      ]),
      this.ingredientModel.aggregate<{
        minimumStock: number;
        totalQuantity: number;
      }>([
        { $match: { status: 'ACTIVE' } },
        {
          $lookup: {
            from: 'zoneStocks',
            localField: '_id',
            foreignField: 'ingredientId',
            as: 'stocks',
          },
        },
        {
          $project: {
            minimumStock: 1,
            totalQuantity: { $sum: '$stocks.quantity' },
          },
        },
      ]),
    ]);

    const lowStockCount = stockLevels.filter(
      (level) =>
        level.totalQuantity > 0 && level.totalQuantity <= level.minimumStock,
    ).length;
    const outOfStockCount = stockLevels.filter(
      (level) => level.totalQuantity <= 0,
    ).length;

    return {
      stockValue: round2(valueResult[0]?.totalValue ?? 0),
      lowStockCount,
      outOfStockCount,
    };
  }

  private async getTopRequestingZone(range: {
    $gte?: Date;
    $lte?: Date;
  }): Promise<{ zoneId: string; zoneName: string; count: number } | null> {
    const [result] = await this.requisitionModel.aggregate<{
      zoneId: string;
      zoneName: string;
      count: number;
    }>([
      { $match: { createdAt: range } },
      { $group: { _id: '$toZoneId', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 1 },
      {
        $lookup: {
          from: 'zones',
          localField: '_id',
          foreignField: '_id',
          as: 'zone',
        },
      },
      { $unwind: '$zone' },
      {
        $project: { _id: 0, zoneId: '$_id', zoneName: '$zone.name', count: 1 },
      },
    ]);
    return result ?? null;
  }

  private async getStockCountStatus(range: {
    $gte?: Date;
    $lte?: Date;
  }): Promise<Record<string, number>> {
    const results = await this.stockCountModel.aggregate<{
      _id: string;
      count: number;
    }>([
      { $match: { createdAt: range } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    return Object.fromEntries(results.map((r) => [r._id, r.count]));
  }

  private async getPurchasingSummary(
    now: Date,
    monthStart: Date,
  ): Promise<DashboardSummary['purchasing']> {
    const [today, thisMonth, lastMonthElapsed] = await Promise.all([
      this.sumMovementCost(
        { referenceType: 'PURCHASE_ORDER', movementType: 'STOCK_IN' },
        this.todayRange(now),
      ),
      this.sumMovementCost(
        { referenceType: 'PURCHASE_ORDER', movementType: 'STOCK_IN' },
        { $gte: monthStart, $lte: now },
      ),
      this.sumMovementCost(
        { referenceType: 'PURCHASE_ORDER', movementType: 'STOCK_IN' },
        this.lastMonthElapsedRange(now, monthStart),
      ),
    ]);
    return {
      today: round2(today),
      thisMonth: round2(thisMonth),
      changePercent: percentChange(thisMonth, lastMonthElapsed),
    };
  }

  private async getWasteSummary(
    now: Date,
    monthStart: Date,
  ): Promise<DashboardSummary['waste']> {
    const [today, thisMonth, lastMonthElapsed] = await Promise.all([
      this.sumMovementCost({ movementType: 'WASTE' }, this.todayRange(now)),
      this.sumMovementCost(
        { movementType: 'WASTE' },
        { $gte: monthStart, $lte: now },
      ),
      this.sumMovementCost(
        { movementType: 'WASTE' },
        this.lastMonthElapsedRange(now, monthStart),
      ),
    ]);
    return {
      today: round2(today),
      thisMonth: round2(thisMonth),
      changePercent: percentChange(thisMonth, lastMonthElapsed),
    };
  }

  private async sumMovementCost(
    match: Record<string, unknown>,
    createdAt: { $gte?: Date; $lte?: Date },
  ): Promise<number> {
    const [result] = await this.stockMovementModel.aggregate<{
      total: number;
    }>([
      { $match: { ...match, createdAt } },
      { $group: { _id: null, total: { $sum: '$totalCost' } } },
    ]);
    return result?.total ?? 0;
  }

  private todayRange(now: Date): { $gte: Date; $lte: Date } {
    return {
      $gte: startOfBusinessDate(businessDate(now)),
      $lte: now,
    };
  }

  /** Last month, cut off at the same elapsed duration as "this month so far" -- for a fair change%. */
  private lastMonthElapsedRange(
    now: Date,
    monthStart: Date,
  ): { $gte: Date; $lte: Date } {
    const lastMonthStart = startOfBusinessDate(
      firstOfMonth(businessDate(now), -1),
    );
    const elapsedMs = now.getTime() - monthStart.getTime();
    return {
      $gte: lastMonthStart,
      $lte: new Date(lastMonthStart.getTime() + elapsedMs),
    };
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function percentChange(current: number, previous: number): number {
  if (previous === 0) {
    return current === 0 ? 0 : 100;
  }
  return round2(((current - previous) / previous) * 100);
}
