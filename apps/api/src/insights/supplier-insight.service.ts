import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  businessDate,
  firstOfMonth,
  startOfBusinessDate,
} from '../common/utils/business-date.util';
import { IngredientsService } from '../ingredients/ingredients.service';
import type { Ingredient } from '../ingredients/schemas/ingredient.schema';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import { ProcurementService } from '../procurement/procurement.service';
import { orderProgress } from '../purchasing/order-progress.util';
import {
  PurchaseOrder,
  type PurchaseOrderDocument,
  type PurchaseOrderStatus,
} from '../purchasing/schemas/purchase-order.schema';
import {
  StockMovement,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import type { Supplier } from '../suppliers/schemas/supplier.schema';
import { SuppliersService } from '../suppliers/suppliers.service';
import type { Unit } from '../units/schemas/unit.schema';
import { UnitsService } from '../units/units.service';
import {
  deliveredOn,
  judgeDelivery,
  onTimeRecord,
  type DeliveryResult,
  type OnTimeRecord,
} from './supplier-delivery.util';

const WINDOW_DAYS = 90;
const RECENT_ORDERS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

type WithId<T> = T & { _id: Types.ObjectId };

export interface SupplierInsight {
  /** Days behind `onTime`, `shortDeliveries` and `items`. */
  days: number;
  spent: { thisMonth: number; lastMonth: number };
  onTime: OnTimeRecord;
  /** Orders closed without everything arriving. */
  shortDeliveries: number;
  lastPurchase: {
    at: Date;
    amount: number;
    ingredientIds: string[];
  } | null;
  items: Array<{
    ingredientId: string;
    /** Base unit. */
    quantity: number;
    amount: number;
    lastCost: number | null;
    /** An active supplier whose latest price is lower; null when this one is the cheapest. */
    cheaper: { supplierId: string; lastCost: number } | null;
    /** False when nobody else has sold it lately, so there is nothing to compare. */
    isCompared: boolean;
  }>;
  orders: Array<{
    id: string;
    code: string;
    status: PurchaseOrderStatus;
    createdAt: Date;
    expectedOn: string | null;
    deliveredOn: string | null;
    result: DeliveryResult;
    rescheduleCount: number;
    isShort: boolean;
    amount: number;
  }>;
  /** Shortest and longest lead time set on what is bought here. */
  leadTimeDays: { min: number; max: number } | null;
}

/** One supplier's record: money, punctuality and prices. Read only. */
@Injectable()
export class SupplierInsightService {
  constructor(
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    @InjectModel(PurchaseOrder.name)
    private readonly purchaseOrderModel: Model<PurchaseOrderDocument>,
    private readonly suppliersService: SuppliersService,
    private readonly ingredientsService: IngredientsService,
    private readonly unitsService: UnitsService,
    private readonly procurementService: ProcurementService,
  ) {}

  async get(id: string): Promise<SupplierInsight> {
    await this.suppliersService.findById(id);
    const today = businessDate();
    const monthStart = startOfBusinessDate(firstOfMonth(today));
    const lastMonthStart = startOfBusinessDate(firstOfMonth(today, -1));
    const windowStart = new Date(Date.now() - WINDOW_DAYS * DAY_MS);
    const [receipts, orders, comparison, suppliers, ingredients, units] =
      await Promise.all([
        // 90 days always reaches back past the start of last month.
        this.movementModel
          .find({
            supplierId: id,
            movementType: 'STOCK_IN',
            createdAt: { $gte: windowStart },
          })
          .select('ingredientId quantity unit totalCost createdAt')
          .sort({ createdAt: -1 })
          .lean<Array<StockMovement & { createdAt: Date }>>(),
        this.purchaseOrderModel
          .find({
            supplierId: id,
            status: { $nin: ['DRAFT', 'REJECTED', 'CANCELLED'] },
          })
          .sort({ createdAt: -1 })
          .limit(200)
          .lean<Array<WithId<PurchaseOrder> & { createdAt: Date }>>(),
        this.procurementService.getPriceComparison(),
        this.suppliersService.findAll() as Promise<Array<WithId<Supplier>>>,
        this.ingredientsService.findAll() as Promise<Array<WithId<Ingredient>>>,
        this.unitsService.findAll() as Promise<Array<WithId<Unit>>>,
      ]);
    const spentBetween = (from: Date, to?: Date) =>
      sumAmount(
        receipts.filter(
          (row) => row.createdAt >= from && (!to || row.createdAt < to),
        ),
      );
    const inWindow = orders.filter((order) => order.createdAt >= windowStart);
    const active = new Set(
      suppliers
        .filter((supplier) => supplier.status === 'ACTIVE')
        .map((supplier) => supplier._id.toString()),
    );
    const unitCode = new Map(units.map((u) => [u._id.toString(), u.code]));
    const ingredientById = new Map(
      ingredients.map((row) => [row._id.toString(), row]),
    );
    const pricesById = new Map(
      comparison.map((row) => [row.ingredientId, row.suppliers]),
    );
    const boughtIds = [
      ...new Set(receipts.map((row) => row.ingredientId.toString())),
    ];
    const items = boughtIds
      .map((ingredientId) => {
        const rows = receipts.filter(
          (row) => row.ingredientId.toString() === ingredientId,
        );
        const baseUnit = unitCode.get(
          ingredientById.get(ingredientId)?.baseUnitId.toString() ?? '',
        );
        const prices = pricesById.get(ingredientId) ?? [];
        const own = prices.find((price) => price.supplierId === id);
        const others = prices.filter(
          (price) => price.supplierId !== id && active.has(price.supplierId),
        );
        // summarizePrices() sorts by price, so the first is the cheapest.
        const best = others[0];
        return {
          ingredientId,
          quantity: roundQuantity(
            rows
              .filter((row) => row.unit === baseUnit)
              .reduce((sum, row) => sum + row.quantity, 0),
          ),
          amount: sumAmount(rows),
          lastCost: own?.lastCost ?? null,
          cheaper:
            own && best && best.lastCost < own.lastCost
              ? { supplierId: best.supplierId, lastCost: best.lastCost }
              : null,
          isCompared: Boolean(own && best),
        };
      })
      .sort((a, b) => b.amount - a.amount);
    const leadTimes = ingredients
      .filter(
        (row) =>
          boughtIds.includes(row._id.toString()) ||
          row.preferredSupplierId?.toString() === id,
      )
      .map((row) => row.leadTimeDays ?? 1);
    return {
      days: WINDOW_DAYS,
      spent: {
        thisMonth: spentBetween(monthStart),
        lastMonth: spentBetween(lastMonthStart, monthStart),
      },
      onTime: onTimeRecord(
        inWindow.map((order) => judgeDelivery(order, today)),
      ),
      shortDeliveries: inWindow.filter((order) => order.shortageClosedAt)
        .length,
      lastPurchase: lastPurchase(receipts),
      items,
      orders: orders.slice(0, RECENT_ORDERS).map((order) => ({
        id: order._id.toString(),
        code: order.code,
        status: order.status,
        createdAt: order.createdAt,
        expectedOn: order.expectedOn ?? null,
        deliveredOn: deliveredOn(order),
        result: judgeDelivery(order, today),
        rescheduleCount: order.rescheduleCount ?? 0,
        isShort: Boolean(order.shortageClosedAt),
        amount: orderProgress(order.items).orderedValue,
      })),
      leadTimeDays:
        leadTimes.length > 0
          ? { min: Math.min(...leadTimes), max: Math.max(...leadTimes) }
          : null,
    };
  }
}

/** Everything received on the latest delivery day. */
function lastPurchase(
  receipts: Array<StockMovement & { createdAt: Date }>,
): SupplierInsight['lastPurchase'] {
  const [latest] = receipts;
  if (!latest) {
    return null;
  }
  const day = businessDate(latest.createdAt);
  const rows = receipts.filter((row) => businessDate(row.createdAt) === day);
  return {
    at: latest.createdAt,
    amount: sumAmount(rows),
    ingredientIds: [...new Set(rows.map((row) => row.ingredientId.toString()))],
  };
}

function sumAmount(rows: Array<{ totalCost: number }>): number {
  return (
    Math.round(rows.reduce((sum, row) => sum + row.totalCost, 0) * 100) / 100
  );
}
