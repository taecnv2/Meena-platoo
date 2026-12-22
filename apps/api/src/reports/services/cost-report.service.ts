import { inZones } from '../../common/utils/zone-access.util';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { round2 } from '../../common/utils/number.util';
import {
  Ingredient,
  type IngredientDocument,
} from '../../ingredients/schemas/ingredient.schema';
import {
  StockMovement,
  type StockMovementDocument,
} from '../../stock-movements/schemas/stock-movement.schema';
import { Zone, type ZoneDocument } from '../../zones/schemas/zone.schema';
import { activityRange } from '../report-period.util';
import {
  COST_MOVEMENT_TYPES,
  BUSINESS_DAY,
  SIGNED_USAGE_COST,
  USAGE_TYPE_LABEL,
  findIngredientsWithUnit,
} from '../report-queries';

export interface CostReportIngredientRow {
  ingredientId: string;
  ingredientName: string;
  cost: number;
}

export interface CostReportZoneRow {
  zoneId: string;
  zoneName: string;
  cost: number;
}

export interface CostReport {
  totalCost: number;
  byIngredient: CostReportIngredientRow[];
  byZone: CostReportZoneRow[];
  byMovementType: Array<{ movementType: string; cost: number }>;
  trend: Array<{ date: string; cost: number }>;
}

@Injectable()
export class CostReportService {
  constructor(
    @InjectModel(Ingredient.name)
    private readonly ingredientModel: Model<IngredientDocument>,
    @InjectModel(Zone.name)
    private readonly zoneModel: Model<ZoneDocument>,
    @InjectModel(StockMovement.name)
    private readonly stockMovementModel: Model<StockMovementDocument>,
  ) {}

  async getReport(
    dateFrom?: string,
    dateTo?: string,
    zoneIds?: string[],
  ): Promise<CostReport> {
    const range = activityRange(dateFrom, dateTo);
    const match: Record<string, unknown> = {
      movementType: { $in: COST_MOVEMENT_TYPES },
      createdAt: { $gte: range.from, $lte: range.to },
      ...inZones(zoneIds),
    };

    const [[facetResult], ingredients, zones] = await Promise.all([
      this.stockMovementModel.aggregate<{
        total: Array<{ total: number }>;
        byIngredient: Array<{ _id: Types.ObjectId; cost: number }>;
        byZone: Array<{ _id: Types.ObjectId; cost: number }>;
        byMovementType: Array<{ _id: string; cost: number }>;
        trend: Array<{ _id: string; cost: number }>;
      }>([
        { $match: match },
        {
          $facet: {
            total: [
              { $group: { _id: null, total: { $sum: SIGNED_USAGE_COST } } },
            ],
            byIngredient: [
              {
                $group: {
                  _id: '$ingredientId',
                  cost: { $sum: SIGNED_USAGE_COST },
                },
              },
              { $sort: { cost: -1 } },
              { $limit: 10 },
            ],
            byZone: [
              { $group: { _id: '$zoneId', cost: { $sum: SIGNED_USAGE_COST } } },
            ],
            byMovementType: [
              {
                $group: {
                  _id: USAGE_TYPE_LABEL,
                  cost: { $sum: SIGNED_USAGE_COST },
                },
              },
            ],
            trend: [
              {
                $group: {
                  _id: {
                    $dateToString: BUSINESS_DAY,
                  },
                  cost: { $sum: SIGNED_USAGE_COST },
                },
              },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ]),
      findIngredientsWithUnit(this.ingredientModel),
      this.zoneModel.find().select('name').lean(),
    ]);

    const ingredientNames = new Map(
      ingredients.map((i) => [i._id.toString(), i.name]),
    );
    const zoneNames = new Map(zones.map((z) => [z._id.toString(), z.name]));

    return {
      totalCost: round2(facetResult.total[0]?.total ?? 0),
      byIngredient: facetResult.byIngredient.map((row) => ({
        ingredientId: row._id.toString(),
        ingredientName: ingredientNames.get(row._id.toString()) ?? '-',
        cost: round2(row.cost),
      })),
      byZone: facetResult.byZone.map((row) => ({
        zoneId: row._id.toString(),
        zoneName: zoneNames.get(row._id.toString()) ?? '-',
        cost: round2(row.cost),
      })),
      byMovementType: facetResult.byMovementType.map((row) => ({
        movementType: row._id,
        cost: round2(row.cost),
      })),
      trend: facetResult.trend.map((row) => ({
        date: row._id,
        cost: round2(row.cost),
      })),
    };
  }
}
