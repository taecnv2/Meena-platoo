import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  BUSINESS_TIME_ZONE,
  businessDate,
  startOfBusinessDate,
} from '../common/utils/business-date.util';
import { IngredientsService } from '../ingredients/ingredients.service';
import type { Ingredient } from '../ingredients/schemas/ingredient.schema';
import {
  SalesDay,
  type SalesDayDocument,
} from '../sales/schemas/sales-day.schema';
import {
  StockMovement,
  type MovementType,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import { Unit, type UnitDocument } from '../units/schemas/unit.schema';
import {
  DAY_MS,
  usageSpanDays,
  USAGE_WINDOW_DAYS,
} from './stock-overview.util';
import {
  patternWindow,
  suggestedZoneMinimum,
  weekdayPattern,
  type WeekdayPattern,
} from './usage-forecast.util';

/** Goods really used. Waste is left out, so throwing away never makes the system ask for more. */
const CONSUMPTION_TYPES: MovementType[] = [
  'STOCK_OUT',
  'PRODUCTION_OUT',
  'AUTO_DEDUCTION',
  'AUTO_DEDUCTION_CANCEL',
];
const SALES_TYPES: MovementType[] = ['AUTO_DEDUCTION', 'AUTO_DEDUCTION_CANCEL'];

const signedQuantity = {
  $cond: [
    { $eq: ['$movementType', 'AUTO_DEDUCTION_CANCEL'] },
    { $multiply: ['$quantity', -1] },
    '$quantity',
  ],
};

/** What one zone uses of one ingredient on an average day; 0 when it only received it. */
export interface ZoneUsageRow {
  ingredientId: string;
  zoneId: string;
  dailyUsage: number;
}

export interface ZoneMinimumSuggestion {
  ingredientId: string;
  averageDailyUsage: number;
  suggestedMinimum: number | null;
}

/** On which weekdays goods are used, and how much each zone uses. Read only. */
@Injectable()
export class UsageForecastService {
  constructor(
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    @InjectModel(SalesDay.name)
    private readonly salesDayModel: Model<SalesDayDocument>,
    @InjectModel(Unit.name)
    private readonly unitModel: Model<UnitDocument>,
    private readonly ingredientsService: IngredientsService,
  ) {}

  /**
   * The weekday pattern of the whole restaurant, by ingredient; one that isn't there has none.
   * Sales count on the day they were sold, not the day someone typed them in.
   */
  async getPatterns(
    ingredientIds?: string[],
  ): Promise<Map<string, WeekdayPattern>> {
    const startedAt = await this.findStart();
    const window = patternWindow(
      businessDate(),
      startedAt && businessDate(startedAt),
    );
    if (!window) {
      return new Map();
    }
    const [units, rows] = await Promise.all([
      this.getUnitCodes(ingredientIds),
      this.movementModel.aggregate<{
        _id: {
          ingredientId: Types.ObjectId;
          unit: string;
          date: string | null;
          salesDayId: Types.ObjectId | null;
        };
        used: number;
      }>([
        {
          $match: {
            ...(ingredientIds
              ? {
                  ingredientId: {
                    $in: ingredientIds.map((id) => new Types.ObjectId(id)),
                  },
                }
              : {}),
            movementType: { $in: CONSUMPTION_TYPES },
            createdAt: { $gte: startOfBusinessDate(window.from) },
          },
        },
        {
          $group: {
            _id: {
              ingredientId: '$ingredientId',
              unit: '$unit',
              date: {
                $cond: [
                  { $in: ['$movementType', SALES_TYPES] },
                  null,
                  {
                    $dateToString: {
                      date: '$createdAt',
                      format: '%Y-%m-%d',
                      timezone: BUSINESS_TIME_ZONE,
                    },
                  },
                ],
              },
              salesDayId: {
                $cond: [
                  { $in: ['$movementType', SALES_TYPES] },
                  '$referenceId',
                  null,
                ],
              },
            },
            used: { $sum: signedQuantity },
          },
        },
      ]),
    ]);
    const salesDayIds = new Set(
      rows.flatMap((row) =>
        row._id.salesDayId ? [row._id.salesDayId.toString()] : [],
      ),
    );
    const salesDays =
      salesDayIds.size > 0
        ? await this.salesDayModel
            .find({ _id: { $in: [...salesDayIds] } })
            .select('date')
            .lean<Array<{ _id: Types.ObjectId; date: string }>>()
        : [];
    const soldOn = new Map(
      salesDays.map((day) => [day._id.toString(), day.date]),
    );

    const usedById = new Map<string, Map<string, number>>();
    for (const { _id, used } of rows) {
      const id = _id.ingredientId.toString();
      const date =
        _id.date ?? soldOn.get(_id.salesDayId?.toString() ?? '') ?? null;
      // Quantities from before a base-unit change are in another unit and don't compare.
      if (!date || units.get(id) !== _id.unit) {
        continue;
      }
      const byDate = usedById.get(id) ?? new Map<string, number>();
      byDate.set(date, (byDate.get(date) ?? 0) + used);
      usedById.set(id, byDate);
    }
    const patterns = new Map<string, WeekdayPattern>();
    for (const [id, usedByDate] of usedById) {
      const pattern = weekdayPattern(usedByDate, window);
      if (pattern) {
        patterns.set(id, pattern);
      }
    }
    return patterns;
  }

  /** Every active ingredient these zones used or received lately. */
  async getZoneUsage(zoneIds: string[]): Promise<ZoneUsageRow[]> {
    if (zoneIds.length === 0) {
      return [];
    }
    const now = new Date();
    const [startedAt, units, rows] = await Promise.all([
      this.findStart(),
      this.getUnitCodes(),
      this.movementModel.aggregate<{
        _id: {
          ingredientId: Types.ObjectId;
          zoneId: Types.ObjectId;
          unit: string;
        };
        used: number;
      }>([
        {
          $match: {
            zoneId: { $in: zoneIds.map((id) => new Types.ObjectId(id)) },
            createdAt: {
              $gte: new Date(now.getTime() - USAGE_WINDOW_DAYS * DAY_MS),
            },
            // A transfer in is not usage, but it shows that this zone works with the item.
            movementType: { $in: [...CONSUMPTION_TYPES, 'TRANSFER_IN'] },
          },
        },
        {
          $group: {
            _id: {
              ingredientId: '$ingredientId',
              zoneId: '$zoneId',
              unit: '$unit',
            },
            used: {
              $sum: {
                $cond: [
                  { $eq: ['$movementType', 'TRANSFER_IN'] },
                  0,
                  signedQuantity,
                ],
              },
            },
          },
        },
      ]),
    ]);
    const days = usageSpanDays(now, startedAt);
    return rows
      .filter(
        (row) => units.get(row._id.ingredientId.toString()) === row._id.unit,
      )
      .map((row) => ({
        ingredientId: row._id.ingredientId.toString(),
        zoneId: row._id.zoneId.toString(),
        dailyUsage: row.used / days,
      }));
  }

  /** What this zone could keep at least, by how it uses each item. */
  async getZoneMinimumSuggestions(
    zoneId: string,
  ): Promise<ZoneMinimumSuggestion[]> {
    const [usage, patterns] = await Promise.all([
      this.getZoneUsage([zoneId]),
      this.getPatterns(),
    ]);
    return usage.map(({ ingredientId, dailyUsage }) => ({
      ingredientId,
      averageDailyUsage: Math.round(dailyUsage * 100) / 100,
      suggestedMinimum: suggestedZoneMinimum(
        dailyUsage,
        patterns.get(ingredientId) ?? null,
      ),
    }));
  }

  private async findStart(): Promise<Date | null> {
    const first = await this.movementModel
      .findOne()
      .sort({ _id: 1 })
      .select('createdAt')
      .lean<{ createdAt: Date } | null>();
    return first?.createdAt ?? null;
  }

  /** The present base unit of each active ingredient. */
  private async getUnitCodes(
    ingredientIds?: string[],
  ): Promise<Map<string, string>> {
    const [ingredients, units] = await Promise.all([
      this.ingredientsService.findAll(ingredientIds) as Promise<
        Array<Ingredient & { _id: Types.ObjectId }>
      >,
      this.unitModel.find().select('code').lean(),
    ]);
    const codes = new Map(
      units.map((unit) => [unit._id.toString(), unit.code]),
    );
    return new Map(
      ingredients
        .filter((row) => row.status === 'ACTIVE')
        .map((row) => [
          row._id.toString(),
          codes.get(row.baseUnitId.toString()) ?? '',
        ]),
    );
  }
}
