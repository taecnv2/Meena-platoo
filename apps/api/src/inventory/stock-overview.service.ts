import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  resolveStockStatus,
  type StockStatus,
} from '../common/utils/stock-status.util';
import { IngredientsService } from '../ingredients/ingredients.service';
import {
  Ingredient,
  type IngredientDocument,
} from '../ingredients/schemas/ingredient.schema';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import {
  StockMovement,
  type MovementType,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import { Unit, type UnitDocument } from '../units/schemas/unit.schema';
import { ZoneStock, type ZoneStockDocument } from './schemas/zone-stock.schema';
import {
  DAY_MS,
  daysLeft,
  suggestedMinimum,
  usageSpanDays,
  USAGE_WINDOW_DAYS,
} from './stock-overview.util';

/** Goods really used up. Transfers and count corrections are not consumption. */
const USAGE_TYPES: MovementType[] = [
  'STOCK_OUT',
  'WASTE',
  'PRODUCTION_OUT',
  'AUTO_DEDUCTION',
];

export interface StockOverviewRow {
  ingredientId: string;
  /** Zones the caller may see that hold this ingredient. */
  zones: Array<{
    zoneId: string;
    quantity: number;
    lastMovedAt: Date | null;
  }>;
  /** Sum of `zones` (the whole restaurant for an all-zone user). */
  quantity: number;
  value: number;
  /** Judged on the whole restaurant's total, whatever zones the caller sees. */
  status: StockStatus;
  daysLeft: number | null;
  averageDailyUsage: number;
  /** Same without waste: what forecasts use, so throwing goods away never makes the system buy more. */
  averageDailyConsumption: number;
  suggestedMinimum: number | null;
  /** Has stock but nothing moved during the whole usage window. */
  isIdle: boolean;
  /** False when it was never received into any zone. */
  isStocked: boolean;
  /** Latest movement in the caller's zones; null when nothing ever moved there. */
  lastMovedAt: Date | null;
  /** Price per base unit the last time it was bought. */
  lastPurchaseCost: number | null;
}

export interface StockOverview {
  /** Days the usage average covers. */
  usageDays: number;
  /** False when `quantity` covers only some of the restaurant's zones. */
  isWholeRestaurant: boolean;
  rows: StockOverviewRow[];
}

@Injectable()
export class StockOverviewService {
  constructor(
    @InjectModel(ZoneStock.name)
    private readonly zoneStockModel: Model<ZoneStockDocument>,
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    @InjectModel(Unit.name)
    private readonly unitModel: Model<UnitDocument>,
    @InjectModel(Ingredient.name)
    private readonly ingredientModel: Model<IngredientDocument>,
    private readonly ingredientsService: IngredientsService,
  ) {}

  /** `ingredientIds` answers for those only; far cheaper than picking rows out of the whole list. */
  async getOverview({
    zoneIds,
    ingredientIds,
  }: {
    zoneIds?: string[];
    ingredientIds?: string[];
  } = {}): Promise<StockOverview> {
    const now = new Date();
    const from = new Date(now.getTime() - USAGE_WINDOW_DAYS * DAY_MS);
    const ids = ingredientIds?.map((id) => new Types.ObjectId(id));
    const onlyThese = ids ? { ingredientId: { $in: ids } } : {};
    const [
      ingredients,
      balances,
      activity,
      purchases,
      firstMovement,
      units,
      latest,
    ] = await Promise.all([
      this.ingredientsService.findAll(ingredientIds) as Promise<
        Array<Ingredient & { _id: Types.ObjectId }>
      >,
      this.zoneStockModel.find(onlyThese).lean(),
      this.movementModel.aggregate<{
        _id: { ingredientId: Types.ObjectId; unit: string };
        used: number;
        wasted: number;
      }>([
        { $match: { ...onlyThese, createdAt: { $gte: from } } },
        {
          $group: {
            _id: { ingredientId: '$ingredientId', unit: '$unit' },
            used: {
              $sum: {
                $switch: {
                  branches: [
                    {
                      case: { $in: ['$movementType', USAGE_TYPES] },
                      then: '$quantity',
                    },
                    {
                      // A cancelled sales day was never really used.
                      case: {
                        $eq: ['$movementType', 'AUTO_DEDUCTION_CANCEL'],
                      },
                      then: { $multiply: ['$quantity', -1] },
                    },
                  ],
                  default: 0,
                },
              },
            },
            wasted: {
              $sum: {
                $cond: [{ $eq: ['$movementType', 'WASTE'] }, '$quantity', 0],
              },
            },
          },
        },
      ]),
      this.findLastPrices(ids),
      this.movementModel
        .findOne()
        .sort({ _id: 1 })
        .select('createdAt')
        .lean<{ createdAt: Date } | null>(),
      this.unitModel.find().select('code').lean(),
      this.findLastMoves(ids),
    ]);

    const startedAt = firstMovement?.createdAt ?? null;
    const usageDays = usageSpanDays(now, startedAt);
    const hasFullWindow = startedAt !== null && startedAt <= from;
    const allowed = zoneIds ? new Set(zoneIds) : null;
    const usedById = new Map(
      activity.map((row) => [usageKey(row._id), row.used]),
    );
    const consumedById = new Map(
      activity.map((row) => [usageKey(row._id), row.used - row.wasted]),
    );
    const costById = new Map(
      purchases.map((row) => [usageKey(row._id), row.cost]),
    );
    const movedIds = new Set(
      activity.map((row) => row._id.ingredientId.toString()),
    );
    const lastMovedAt = new Map(
      latest.map((row) => [
        placeKey(row._id.ingredientId.toString(), row._id.zoneId.toString()),
        row.at,
      ]),
    );
    const unitCodeById = new Map(
      units.map((unit) => [unit._id.toString(), unit.code]),
    );
    const balancesById = new Map<
      string,
      Array<{ zoneId: string; quantity: number }>
    >();
    for (const balance of balances) {
      const id = balance.ingredientId.toString();
      const list = balancesById.get(id) ?? [];
      list.push({
        zoneId: balance.zoneId.toString(),
        quantity: roundQuantity(balance.quantity),
      });
      balancesById.set(id, list);
    }

    const rows = ingredients.map((ingredient): StockOverviewRow => {
      const id = ingredient._id.toString();
      const everyZone = balancesById.get(id) ?? [];
      const zones = everyZone.filter(
        (row) => !allowed || allowed.has(row.zoneId),
      );
      const total = sum(everyZone);
      const quantity = sum(zones);
      // Movements are in the base unit of their day; ones from before a unit change don't compare.
      const key = usageKey({
        ingredientId: ingredient._id,
        unit: unitCodeById.get(ingredient.baseUnitId.toString()) ?? '',
      });
      const averageDailyUsage = (usedById.get(key) ?? 0) / usageDays;
      return {
        ingredientId: id,
        zones: zones
          .filter((row) => row.quantity > 0)
          .map((row) => ({
            ...row,
            lastMovedAt: lastMovedAt.get(placeKey(id, row.zoneId)) ?? null,
          })),
        quantity,
        value: Math.round(quantity * ingredient.defaultCost * 100) / 100,
        status: resolveStockStatus(total, ingredient.minimumStock),
        daysLeft: daysLeft(total, averageDailyUsage),
        averageDailyUsage: Math.round(averageDailyUsage * 100) / 100,
        averageDailyConsumption: roundQuantity(
          (consumedById.get(key) ?? 0) / usageDays,
        ),
        suggestedMinimum: suggestedMinimum(averageDailyUsage),
        isIdle: hasFullWindow && total > 0 && !movedIds.has(id),
        isStocked: everyZone.length > 0,
        lastMovedAt: zones.reduce<Date | null>((newest, row) => {
          const at = lastMovedAt.get(placeKey(id, row.zoneId)) ?? null;
          return at && (!newest || at > newest) ? at : newest;
        }, null),
        lastPurchaseCost: costById.get(key) ?? null,
      };
    });
    // Inactive items matter only while some are still on the shelf.
    const inactive = new Set(
      ingredients
        .filter((ingredient) => ingredient.status !== 'ACTIVE')
        .map((ingredient) => ingredient._id.toString()),
    );
    return {
      usageDays,
      isWholeRestaurant: !allowed,
      rows: rows.filter(
        (row) => !inactive.has(row.ingredientId) || row.quantity > 0,
      ),
    };
  }

  /**
   * Last price paid per ingredient, in its present base unit. One index seek per ingredient, so
   * it costs the same however long the history gets.
   */
  private findLastPrices(
    ids?: Types.ObjectId[],
  ): Promise<
    Array<{ _id: { ingredientId: Types.ObjectId; unit: string }; cost: number }>
  > {
    return this.ingredientModel.aggregate([
      ...(ids ? [{ $match: { _id: { $in: ids } } }] : []),
      {
        $lookup: {
          from: 'units',
          localField: 'baseUnitId',
          foreignField: '_id',
          as: 'unit',
        },
      },
      { $unwind: '$unit' },
      {
        $lookup: {
          from: 'stockMovements',
          let: { ingredientId: '$_id', unit: '$unit.code' },
          pipeline: [
            {
              $match: {
                movementType: 'STOCK_IN',
                unitCost: { $gt: 0 },
                $expr: {
                  $and: [
                    { $eq: ['$ingredientId', '$$ingredientId'] },
                    { $eq: ['$unit', '$$unit'] },
                  ],
                },
              },
            },
            { $sort: { createdAt: -1 } },
            { $limit: 1 },
          ],
          as: 'purchase',
        },
      },
      { $unwind: '$purchase' },
      {
        $project: {
          _id: { ingredientId: '$_id', unit: '$unit.code' },
          cost: '$purchase.unitCost',
        },
      },
    ]);
  }

  /** When each stocked ingredient last moved in each zone; one index seek per stock row. */
  private findLastMoves(ids?: Types.ObjectId[]): Promise<
    Array<{
      _id: { ingredientId: Types.ObjectId; zoneId: Types.ObjectId };
      at: Date;
    }>
  > {
    return this.zoneStockModel.aggregate([
      ...(ids ? [{ $match: { ingredientId: { $in: ids } } }] : []),
      {
        $lookup: {
          from: 'stockMovements',
          let: { ingredientId: '$ingredientId', zoneId: '$zoneId' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$ingredientId', '$$ingredientId'] },
                    { $eq: ['$zoneId', '$$zoneId'] },
                  ],
                },
              },
            },
            { $sort: { createdAt: -1 } },
            { $limit: 1 },
            { $project: { createdAt: 1 } },
          ],
          as: 'movement',
        },
      },
      { $unwind: '$movement' },
      {
        $project: {
          _id: { ingredientId: '$ingredientId', zoneId: '$zoneId' },
          at: '$movement.createdAt',
        },
      },
    ]);
  }
}

function usageKey(id: { ingredientId: Types.ObjectId; unit: string }): string {
  return `${id.ingredientId.toString()}|${id.unit}`;
}

function placeKey(ingredientId: string, zoneId: string): string {
  return `${ingredientId}|${zoneId}`;
}

function sum(rows: Array<{ quantity: number }>): number {
  return roundQuantity(rows.reduce((total, row) => total + row.quantity, 0));
}
