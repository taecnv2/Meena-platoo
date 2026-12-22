import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  addDays,
  businessDate,
  isCalendarDate,
} from '../common/utils/business-date.util';
import { lastSalesDayCounted } from '../common/utils/count-coverage.util';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import {
  ZoneStock,
  ZoneStockDocument,
} from '../inventory/schemas/zone-stock.schema';
import { round2 } from '../recipes/recipe-cost.util';
import { RecipesService } from '../recipes/recipes.service';
import { SalesDay, SalesDayDocument } from '../sales/schemas/sales-day.schema';
import {
  StockCount,
  StockCountDocument,
} from '../stock-counts/schemas/stock-count.schema';
import {
  IN_MOVEMENT_TYPES,
  StockMovement,
  StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import {
  actualUsage,
  pickWindow,
  type CountPoint,
  type UsageParts,
} from './usage-variance.util';

/** How far back to look for the count a period starts from. */
const OPENING_LOOKBACK_DAYS = 31;
const DEFAULT_DAYS = 7;
const MAX_DAYS = 62;
/** Differences up to this are normal: trimming, spoon sizes, rounding. */
export const VARIANCE_THRESHOLD_PERCENT = 5;

export interface UsageVarianceRow extends UsageParts {
  ingredientId: string;
  zoneId: string;
  /** Sales days compared, both inclusive. */
  salesFrom: string;
  salesTo: string;
  countedAt: Date;
  /** No earlier count: the start is the system's balance, so the result is less certain. */
  isOpeningEstimated: boolean;
  expected: number;
  /** Dishes or bottles sold that use it. */
  soldQuantity: number;
  difference: number;
  differencePercent: number;
  differenceValue: number;
  isOver: boolean;
}

export interface UsageVarianceReport {
  dateFrom: string;
  dateTo: string;
  thresholdPercent: number;
  rows: UsageVarianceRow[];
  /** Baht of everything used beyond the recipes. */
  overValue: number;
  overCount: number;
  overCountValue: number;
  lastCountedAt: Date | null;
  /** Used by sold dishes but not counted in the period. */
  uncounted: Array<{ ingredientId: string; zoneId: string }>;
  /** Base unit changed midway: the numbers can't be compared. */
  incomparable: Array<{ ingredientId: string; zoneId: string }>;
  /** Days in the compared windows without recorded sales (fine if the shop was closed). */
  missingSalesDates: string[];
}

interface Usage {
  date: string;
  quantity: number;
  unit: string;
  sold: number;
}

@Injectable()
export class UsageVarianceService {
  constructor(
    @InjectModel(SalesDay.name)
    private readonly salesDayModel: Model<SalesDayDocument>,
    @InjectModel(StockCount.name)
    private readonly stockCountModel: Model<StockCountDocument>,
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    @InjectModel(ZoneStock.name)
    private readonly zoneStockModel: Model<ZoneStockDocument>,
    private readonly recipesService: RecipesService,
  ) {}

  async getReport(params: {
    dateFrom?: string;
    dateTo?: string;
    /** undefined = every zone. */
    zoneIds?: string[];
  }): Promise<UsageVarianceReport> {
    if (
      [params.dateFrom, params.dateTo].some(
        (date) => date && !isCalendarDate(date),
      )
    ) {
      throw new BadRequestException('วันที่ไม่ถูกต้อง');
    }
    const dateTo = params.dateTo || businessDate();
    const dateFrom = params.dateFrom || addDays(dateTo, 1 - DEFAULT_DAYS);
    if (dateFrom > dateTo || addDays(dateFrom, MAX_DAYS) <= dateTo) {
      throw new BadRequestException(`ช่วงวันที่ต้องไม่เกิน ${MAX_DAYS} วัน`);
    }
    const allowed = params.zoneIds ? new Set(params.zoneIds) : null;
    const earliest = addDays(dateFrom, -OPENING_LOOKBACK_DAYS);
    const [days, counts, context] = await Promise.all([
      this.salesDayModel
        .find({ date: { $gte: earliest, $lte: dateTo }, status: 'ACTIVE' })
        .select('date lines.quantity lines.usages')
        .lean(),
      this.stockCountModel
        .find({
          status: 'APPROVED',
          createdAt: { $gte: startOfBusinessDay(earliest) },
          ...(params.zoneIds && { zoneId: { $in: params.zoneIds } }),
        })
        .sort({ createdAt: 1 })
        .select(
          'zoneId createdAt items.ingredientId items.actualQuantity items.unit',
        )
        .lean<Array<StockCount & { createdAt: Date }>>(),
      this.recipesService.loadCostContext(),
    ]);

    const usagesByPlace = new Map<string, Usage[]>();
    for (const day of days) {
      for (const line of day.lines) {
        for (const usage of line.usages) {
          const zoneId = usage.zoneId.toString();
          if (allowed && !allowed.has(zoneId)) {
            continue;
          }
          push(usagesByPlace, `${usage.ingredientId.toString()}|${zoneId}`, {
            date: day.date,
            quantity: usage.quantity,
            unit: usage.unit,
            sold: line.quantity,
          });
        }
      }
    }
    const countsByPlace = new Map<string, CountPoint[]>();
    for (const count of counts) {
      for (const item of count.items) {
        push(
          countsByPlace,
          `${item.ingredientId.toString()}|${count.zoneId.toString()}`,
          {
            countedAt: count.createdAt,
            covers: lastSalesDayCounted(count.createdAt),
            quantity: item.actualQuantity,
            unit: item.unit,
          },
        );
      }
    }

    const uncounted: UsageVarianceReport['uncounted'] = [];
    const windows = [...usagesByPlace].flatMap(([place, usages]) => {
      const [ingredientId, zoneId] = place.split('|');
      const window = pickWindow(
        countsByPlace.get(place) ?? [],
        dateFrom,
        dateTo,
      );
      if (!window) {
        if (usages.some((usage) => usage.date >= dateFrom)) {
          uncounted.push({ ingredientId, zoneId });
        }
        return [];
      }
      return [
        {
          ingredientId,
          zoneId,
          usages,
          ...window,
          startAt: window.opening?.countedAt ?? startOfBusinessDay(dateFrom),
          salesFrom: window.opening
            ? addDays(window.opening.covers, 1)
            : dateFrom,
          salesTo: window.closing.covers,
        },
      ];
    });

    const { movementsByPlace, balances } = await this.loadStock(windows);
    const rows: UsageVarianceRow[] = [];
    const incomparable: UsageVarianceReport['incomparable'] = [];
    const recordedDates = new Set(days.map((day) => day.date));
    const missing = new Set<string>();
    for (const window of windows) {
      const { ingredientId, zoneId, opening, closing, startAt } = window;
      const place = `${ingredientId}|${zoneId}`;
      const usages = window.usages.filter(
        (usage) =>
          usage.date >= window.salesFrom && usage.date <= window.salesTo,
      );
      const expected = roundQuantity(
        usages.reduce((sum, usage) => sum + usage.quantity, 0),
      );
      if (expected <= 0) {
        continue;
      }
      const ingredient = context.ingredients.get(ingredientId);
      const unit = context.units.get(ingredient?.baseUnitId.toString() ?? '');
      const since = (movementsByPlace.get(place) ?? []).filter(
        (row) => row.createdAt > startAt,
      );
      const sameUnit =
        unit !== undefined &&
        [closing, ...(opening ? [opening] : []), ...usages].every(
          (row) => row.unit === unit.code,
        ) &&
        since.every((row) => row.unit === unit.code);
      if (!ingredient || !sameUnit) {
        incomparable.push({ ingredientId, zoneId });
        continue;
      }
      const openingQuantity =
        opening?.quantity ??
        (balances.get(place) ?? 0) -
          since.reduce(
            (sum, row) =>
              sum +
              (IN_MOVEMENT_TYPES.includes(row.movementType)
                ? row.quantity
                : -row.quantity),
            0,
          );
      const parts = actualUsage(
        openingQuantity,
        closing.quantity,
        since.filter((row) => row.createdAt <= closing.countedAt),
      );
      const difference = roundQuantity(parts.actual - expected);
      const differencePercent = Math.round((difference / expected) * 1000) / 10;
      rows.push({
        ingredientId,
        zoneId,
        salesFrom: window.salesFrom,
        salesTo: window.salesTo,
        countedAt: closing.countedAt,
        isOpeningEstimated: !opening,
        ...parts,
        expected,
        soldQuantity: roundQuantity(
          usages.reduce((sum, usage) => sum + usage.sold, 0),
        ),
        difference,
        differencePercent,
        differenceValue: round2(difference * ingredient.defaultCost),
        isOver: differencePercent > VARIANCE_THRESHOLD_PERCENT,
      });
      for (
        let date = window.salesFrom;
        date <= window.salesTo;
        date = addDays(date, 1)
      ) {
        if (!recordedDates.has(date)) {
          missing.add(date);
        }
      }
    }
    rows.sort((a, b) => b.differenceValue - a.differenceValue);
    const over = rows.filter((row) => row.isOver);
    return {
      dateFrom,
      dateTo,
      thresholdPercent: VARIANCE_THRESHOLD_PERCENT,
      rows,
      overValue: round2(
        rows.reduce((sum, row) => sum + Math.max(0, row.differenceValue), 0),
      ),
      overCount: over.length,
      overCountValue: round2(
        over.reduce((sum, row) => sum + row.differenceValue, 0),
      ),
      lastCountedAt: rows.reduce<Date | null>(
        (last, row) => (!last || row.countedAt > last ? row.countedAt : last),
        null,
      ),
      uncounted,
      incomparable,
      missingSalesDates: [...missing].sort(),
    };
  }

  private async loadStock(
    windows: Array<{ ingredientId: string; startAt: Date; opening: unknown }>,
  ) {
    const movementsByPlace = new Map<
      string,
      Array<StockMovement & { createdAt: Date }>
    >();
    if (windows.length === 0) {
      return { movementsByPlace, balances: new Map<string, number>() };
    }
    const ingredientIds = [
      ...new Set(windows.map((window) => window.ingredientId)),
    ].map((id) => new Types.ObjectId(id));
    const since = new Date(
      Math.min(...windows.map((window) => window.startAt.getTime())),
    );
    const [movements, stocks] = await Promise.all([
      this.movementModel
        .find({
          ingredientId: { $in: ingredientIds },
          createdAt: { $gt: since },
        })
        .select(
          'ingredientId zoneId movementType referenceType reason quantity unit createdAt',
        )
        .lean<Array<StockMovement & { createdAt: Date }>>(),
      this.zoneStockModel.find({ ingredientId: { $in: ingredientIds } }).lean(),
    ]);
    for (const row of movements) {
      push(
        movementsByPlace,
        `${row.ingredientId.toString()}|${row.zoneId.toString()}`,
        row,
      );
    }
    return {
      movementsByPlace,
      balances: new Map(
        stocks.map((row) => [
          `${row.ingredientId.toString()}|${row.zoneId.toString()}`,
          row.quantity,
        ]),
      ),
    };
  }
}

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) {
    list.push(value);
  } else {
    map.set(key, [value]);
  }
}

/** Thailand has no daylight saving, so the offset is fixed. */
function startOfBusinessDay(date: string): Date {
  return new Date(`${date}T00:00:00+07:00`);
}
