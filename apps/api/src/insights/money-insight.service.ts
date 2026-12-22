import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  addDays,
  businessDate,
  daysBetween,
  startOfBusinessDate,
} from '../common/utils/business-date.util';
import { IngredientsService } from '../ingredients/ingredients.service';
import type { Ingredient } from '../ingredients/schemas/ingredient.schema';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import { StockOverviewService } from '../inventory/stock-overview.service';
import { ProcurementService } from '../procurement/procurement.service';
import { orderProgress } from '../purchasing/order-progress.util';
import {
  PurchaseOrder,
  type PurchaseOrderDocument,
} from '../purchasing/schemas/purchase-order.schema';
import {
  StockMovement,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import type { Unit } from '../units/schemas/unit.schema';
import { UnitsService } from '../units/units.service';

type WithId<T> = T & { _id: Types.ObjectId };

export const MONEY_WINDOW_DAYS = 30;
const LIST_LIMIT = 5;

export interface MoneyInsight {
  days: number;
  /** Used or sold, most expensive first. Quantities are in the base unit. */
  topUsage: Array<{ ingredientId: string; quantity: number; cost: number }>;
  /** Latest price above the same supplier's previous three, bought in the window. */
  priceIncreases: Array<{
    ingredientId: string;
    supplierId: string;
    lastCost: number;
    changePercent: number;
    isOverThreshold: boolean;
  }>;
  priceAlertPercent: number;
  openOrders: {
    count: number;
    overdue: { count: number; outstandingValue: number };
    rows: Array<{
      id: string;
      code: string;
      supplierId: string;
      receivedPercent: number;
      outstandingValue: number;
      expectedOn: string | null;
      /** Positive = that many days late; null without a delivery date. */
      daysLate: number | null;
    }>;
  };
  idle: {
    count: number;
    value: number;
    rows: Array<{ ingredientId: string; days: number; value: number }>;
  };
}

/** The dashboard's "where is the money" boxes. Restaurant-wide, read only. */
@Injectable()
export class MoneyInsightService {
  constructor(
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    @InjectModel(PurchaseOrder.name)
    private readonly purchaseOrderModel: Model<PurchaseOrderDocument>,
    private readonly ingredientsService: IngredientsService,
    private readonly unitsService: UnitsService,
    private readonly stockOverviewService: StockOverviewService,
    private readonly procurementService: ProcurementService,
  ) {}

  async get(): Promise<MoneyInsight> {
    const today = businessDate();
    const since = startOfBusinessDate(addDays(today, 1 - MONEY_WINDOW_DAYS));
    const [topUsage, comparison, settings, openOrders, idle] =
      await Promise.all([
        this.getTopUsage(since),
        this.procurementService.getPriceComparison(),
        this.procurementService.getSettings(),
        this.getOpenOrders(today),
        this.getIdle(today),
      ]);
    return {
      days: MONEY_WINDOW_DAYS,
      topUsage,
      priceIncreases: comparison
        .flatMap((row) =>
          row.suppliers.map((supplier) => ({
            ingredientId: row.ingredientId,
            supplierId: supplier.supplierId,
            lastCost: supplier.lastCost,
            lastAt: supplier.lastAt,
            changePercent: supplier.changePercent ?? 0,
          })),
        )
        .filter((row) => row.changePercent > 0 && row.lastAt >= since)
        .sort((a, b) => b.changePercent - a.changePercent)
        .slice(0, LIST_LIMIT)
        .map(({ ingredientId, supplierId, lastCost, changePercent }) => ({
          ingredientId,
          supplierId,
          lastCost,
          changePercent,
          isOverThreshold: changePercent >= settings.priceAlertPercent,
        })),
      priceAlertPercent: settings.priceAlertPercent,
      openOrders,
      idle,
    };
  }

  private async getTopUsage(since: Date): Promise<MoneyInsight['topUsage']> {
    const signed = (field: string) => ({
      $sum: {
        $cond: [
          { $eq: ['$movementType', 'AUTO_DEDUCTION_CANCEL'] },
          { $multiply: [field, -1] },
          field,
        ],
      },
    });
    const [rows, ingredients, units] = await Promise.all([
      this.movementModel.aggregate<{
        _id: Types.ObjectId;
        cost: number;
        byUnit: Array<{ unit: string; quantity: number }>;
      }>([
        {
          $match: {
            createdAt: { $gte: since },
            movementType: {
              $in: ['STOCK_OUT', 'AUTO_DEDUCTION', 'AUTO_DEDUCTION_CANCEL'],
            },
          },
        },
        {
          $group: {
            _id: { ingredientId: '$ingredientId', unit: '$unit' },
            quantity: signed('$quantity'),
            cost: signed('$totalCost'),
          },
        },
        {
          $group: {
            _id: '$_id.ingredientId',
            cost: { $sum: '$cost' },
            byUnit: { $push: { unit: '$_id.unit', quantity: '$quantity' } },
          },
        },
        { $match: { cost: { $gt: 0 } } },
        { $sort: { cost: -1 } },
        { $limit: LIST_LIMIT },
      ]),
      this.ingredientsService.findAll() as Promise<Array<WithId<Ingredient>>>,
      this.unitsService.findAll() as Promise<Array<WithId<Unit>>>,
    ]);
    const unitCode = new Map(units.map((u) => [u._id.toString(), u.code]));
    const baseUnit = new Map(
      ingredients.map((row) => [
        row._id.toString(),
        unitCode.get(row.baseUnitId.toString()),
      ]),
    );
    return rows.map((row) => {
      const ingredientId = row._id.toString();
      return {
        ingredientId,
        // Use from before a base-unit change is counted in money only.
        quantity: roundQuantity(
          row.byUnit.find((entry) => entry.unit === baseUnit.get(ingredientId))
            ?.quantity ?? 0,
        ),
        cost: round2(row.cost),
      };
    });
  }

  private async getOpenOrders(
    today: string,
  ): Promise<MoneyInsight['openOrders']> {
    const orders = await this.purchaseOrderModel
      .find({ status: { $in: ['APPROVED', 'PARTIALLY_RECEIVED'] } })
      .select('code supplierId items expectedOn')
      .lean<Array<WithId<PurchaseOrder>>>();
    const rows = orders
      .map((order) => {
        const progress = orderProgress(order.items);
        return {
          id: order._id.toString(),
          code: order.code,
          supplierId: order.supplierId.toString(),
          receivedPercent: progress.receivedPercent,
          outstandingValue: progress.outstandingValue,
          expectedOn: order.expectedOn ?? null,
          daysLate: order.expectedOn
            ? daysBetween(order.expectedOn, today)
            : null,
        };
      })
      .sort((a, b) =>
        (a.expectedOn ?? '9999').localeCompare(b.expectedOn ?? '9999'),
      );
    const overdue = rows.filter((row) => (row.daysLate ?? 0) > 0);
    return {
      count: rows.length,
      overdue: {
        count: overdue.length,
        outstandingValue: round2(
          overdue.reduce((sum, row) => sum + row.outstandingValue, 0),
        ),
      },
      rows: rows.slice(0, LIST_LIMIT),
    };
  }

  private async getIdle(today: string): Promise<MoneyInsight['idle']> {
    const { rows } = await this.stockOverviewService.getOverview();
    const idle = rows.filter((row) => row.isIdle);
    if (idle.length === 0) {
      return { count: 0, value: 0, rows: [] };
    }
    const lastMoves = await this.movementModel.aggregate<{
      _id: Types.ObjectId;
      at: Date;
    }>([
      {
        $match: {
          ingredientId: {
            $in: idle.map((row) => new Types.ObjectId(row.ingredientId)),
          },
        },
      },
      { $group: { _id: '$ingredientId', at: { $max: '$createdAt' } } },
    ]);
    const movedAt = new Map(
      lastMoves.map((row) => [row._id.toString(), row.at]),
    );
    return {
      count: idle.length,
      value: round2(idle.reduce((sum, row) => sum + row.value, 0)),
      rows: idle
        .sort((a, b) => b.value - a.value)
        .slice(0, LIST_LIMIT)
        .map((row) => {
          const at = movedAt.get(row.ingredientId);
          return {
            ingredientId: row.ingredientId,
            days: at ? daysBetween(businessDate(at), today) : MONEY_WINDOW_DAYS,
            value: row.value,
          };
        }),
    };
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
