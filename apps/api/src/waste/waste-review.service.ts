import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  businessDate,
  firstOfMonth,
  startOfBusinessDate,
} from '../common/utils/business-date.util';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import {
  ZoneStock,
  type ZoneStockDocument,
} from '../inventory/schemas/zone-stock.schema';
import {
  StockMovement,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import {
  Waste,
  type WasteDocument,
  type WasteReason,
} from './schemas/waste.schema';

export const REPEAT_WINDOW_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface WasteTotals {
  count: number;
  value: number;
}

export interface WasteReviewItem {
  wasteId: string;
  /** Stock in that zone now, and after this and nothing else is approved. */
  zoneQuantity: number;
  leftAfter: number;
  /** Reports of the same item in the same zone in the 7 days up to this one, itself included. */
  repeats: WasteTotals;
}

export interface WasteReview {
  pending: WasteTotals & { items: WasteReviewItem[] };
  /** Approved, by the day it was reported. */
  thisMonth: WasteTotals;
  lastMonth: WasteTotals;
  /** Waste as % of everything used, sold or thrown away this month; null when nothing was. */
  percentOfUsage: number | null;
  byReason: Array<{ reason: WasteReason } & WasteTotals>;
  /** Reported most often in the last 7 days, when more than once. */
  mostRepeated: ({ ingredientId: string; zoneId: string } & WasteTotals) | null;
}

type WasteRow = Pick<
  Waste,
  'ingredientId' | 'zoneId' | 'quantity' | 'unitCost' | 'reason' | 'status'
> & { _id: Types.ObjectId; createdAt: Date };

/** What an approver needs next to a waste report. Read only. */
@Injectable()
export class WasteReviewService {
  constructor(
    @InjectModel(Waste.name)
    private readonly wasteModel: Model<WasteDocument>,
    @InjectModel(ZoneStock.name)
    private readonly zoneStockModel: Model<ZoneStockDocument>,
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
  ) {}

  async getReview(zoneIds?: string[]): Promise<WasteReview> {
    const now = new Date();
    const today = businessDate(now);
    const monthStart = startOfBusinessDate(firstOfMonth(today));
    const lastMonthStart = startOfBusinessDate(firstOfMonth(today, -1));
    const zoneFilter = zoneIds ? { zoneId: { $in: zoneIds } } : {};
    const fields =
      'ingredientId zoneId quantity unitCost reason status createdAt';
    const [pending, approved] = await Promise.all([
      this.wasteModel
        .find({ ...zoneFilter, status: 'PENDING_APPROVAL' })
        .select(fields)
        .lean<WasteRow[]>(),
      this.wasteModel
        .find({
          ...zoneFilter,
          status: 'APPROVED',
          createdAt: { $gte: lastMonthStart },
        })
        .select(fields)
        .lean<WasteRow[]>(),
    ]);
    // Reports waiting longer than last month still need their own week to look back on.
    const oldest = pending.reduce(
      (first, row) => Math.min(first, row.createdAt.getTime()),
      now.getTime(),
    );
    const recent = await this.wasteModel
      .find({
        ...zoneFilter,
        status: { $ne: 'REJECTED' },
        createdAt: { $gte: new Date(oldest - REPEAT_WINDOW_DAYS * DAY_MS) },
      })
      .select(fields)
      .lean<WasteRow[]>();
    const balances = await this.zoneStockModel
      .find({
        ...zoneFilter,
        ingredientId: { $in: pending.map((row) => row.ingredientId) },
      })
      .lean();
    const onHand = new Map(balances.map((row) => [placeOf(row), row.quantity]));

    const usage = await this.movementModel.aggregate<{
      _id: string;
      cost: number;
    }>([
      {
        $match: {
          createdAt: { $gte: monthStart },
          movementType: {
            $in: [
              'STOCK_OUT',
              'AUTO_DEDUCTION',
              'AUTO_DEDUCTION_CANCEL',
              'WASTE',
            ],
          },
          // Aggregations don't cast ids the way find() does.
          ...(zoneIds
            ? { zoneId: { $in: zoneIds.map((id) => new Types.ObjectId(id)) } }
            : {}),
        },
      },
      { $group: { _id: '$movementType', cost: { $sum: '$totalCost' } } },
    ]);
    const cost = (type: string) =>
      usage.find((row) => row._id === type)?.cost ?? 0;
    const allCost =
      cost('STOCK_OUT') +
      cost('AUTO_DEDUCTION') -
      cost('AUTO_DEDUCTION_CANCEL') +
      cost('WASTE');

    const thisMonth = approved.filter((row) => row.createdAt >= monthStart);
    const byReason = new Map<WasteReason, WasteRow[]>();
    for (const row of thisMonth) {
      byReason.set(row.reason, [...(byReason.get(row.reason) ?? []), row]);
    }
    return {
      pending: {
        ...totals(pending),
        items: pending.map((row) => {
          const zoneQuantity = roundQuantity(onHand.get(placeOf(row)) ?? 0);
          return {
            wasteId: row._id.toString(),
            zoneQuantity,
            leftAfter: roundQuantity(zoneQuantity - row.quantity),
            repeats: totals(repeatsOf(row, recent)),
          };
        }),
      },
      thisMonth: totals(thisMonth),
      lastMonth: totals(approved.filter((row) => row.createdAt < monthStart)),
      percentOfUsage:
        allCost > 0 ? Math.round((cost('WASTE') / allCost) * 1000) / 10 : null,
      byReason: [...byReason]
        .map(([reason, rows]) => ({ reason, ...totals(rows) }))
        .sort((a, b) => b.value - a.value),
      mostRepeated: mostRepeated(
        recent.filter(
          (row) =>
            row.createdAt.getTime() >=
            now.getTime() - REPEAT_WINDOW_DAYS * DAY_MS,
        ),
      ),
    };
  }
}

function placeOf(row: {
  ingredientId: Types.ObjectId;
  zoneId: Types.ObjectId;
}): string {
  return `${row.ingredientId.toString()}|${row.zoneId.toString()}`;
}

function repeatsOf(row: WasteRow, rows: WasteRow[]): WasteRow[] {
  const until = row.createdAt.getTime();
  return rows.filter(
    (other) =>
      placeOf(other) === placeOf(row) &&
      other.createdAt.getTime() <= until &&
      other.createdAt.getTime() >= until - REPEAT_WINDOW_DAYS * DAY_MS,
  );
}

function mostRepeated(rows: WasteRow[]): WasteReview['mostRepeated'] {
  const groups = new Map<string, WasteRow[]>();
  for (const row of rows) {
    groups.set(placeOf(row), [...(groups.get(placeOf(row)) ?? []), row]);
  }
  const [top] = [...groups.values()].sort(
    (a, b) => b.length - a.length || totals(b).value - totals(a).value,
  );
  return top && top.length > 1
    ? {
        ingredientId: top[0].ingredientId.toString(),
        zoneId: top[0].zoneId.toString(),
        ...totals(top),
      }
    : null;
}

function totals(
  rows: Array<Pick<Waste, 'quantity' | 'unitCost'>>,
): WasteTotals {
  const value = rows.reduce((sum, row) => sum + row.quantity * row.unitCost, 0);
  return { count: rows.length, value: Math.round(value * 100) / 100 };
}
