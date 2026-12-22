import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { round2 } from '../../common/utils/number.util';
import {
  Ingredient,
  type IngredientDocument,
} from '../../ingredients/schemas/ingredient.schema';
import { Waste, type WasteDocument } from '../../waste/schemas/waste.schema';
import { Zone, type ZoneDocument } from '../../zones/schemas/zone.schema';
import { activityRange } from '../report-period.util';
import { BUSINESS_DAY, findIngredientsWithUnit } from '../report-queries';

export interface WasteReportReasonRow {
  reason: string;
  count: number;
  value: number;
}

export interface WasteReportZoneRow {
  zoneId: string;
  zoneName: string;
  count: number;
  value: number;
}

export interface WasteReportIngredientRow {
  ingredientId: string;
  ingredientName: string;
  /** Thai base-unit name for `quantity`. */
  unit: string;
  quantity: number;
  value: number;
}

export interface WasteReport {
  totals: {
    numberOfRecords: number;
    ingredientCount: number;
    totalValue: number;
    pendingCount: number;
  };
  byReason: WasteReportReasonRow[];
  byZone: WasteReportZoneRow[];
  byIngredient: WasteReportIngredientRow[];
  trend: Array<{ date: string; value: number }>;
}

@Injectable()
export class WasteReportService {
  constructor(
    @InjectModel(Ingredient.name)
    private readonly ingredientModel: Model<IngredientDocument>,
    @InjectModel(Zone.name)
    private readonly zoneModel: Model<ZoneDocument>,
    @InjectModel(Waste.name)
    private readonly wasteModel: Model<WasteDocument>,
  ) {}

  async getReport(
    dateFrom?: string,
    dateTo?: string,
    zoneId?: string,
  ): Promise<WasteReport> {
    const range = activityRange(dateFrom, dateTo);
    const approvedMatch: Record<string, unknown> = {
      status: 'APPROVED',
      createdAt: { $gte: range.from, $lte: range.to },
    };
    const pendingMatch: Record<string, unknown> = {
      status: 'PENDING_APPROVAL',
      createdAt: { $gte: range.from, $lte: range.to },
    };
    if (zoneId) {
      const zoneObjectId = new Types.ObjectId(zoneId);
      approvedMatch.zoneId = zoneObjectId;
      pendingMatch.zoneId = zoneObjectId;
    }

    const [[facetResult], pendingCount, ingredients, zones] = await Promise.all(
      [
        this.wasteModel.aggregate<{
          totals: Array<{
            numberOfRecords: number;
            ingredientIds: Types.ObjectId[];
            totalValue: number;
          }>;
          byReason: Array<{ _id: string; count: number; value: number }>;
          byZone: Array<{
            _id: Types.ObjectId;
            count: number;
            value: number;
          }>;
          byIngredient: Array<{
            _id: Types.ObjectId;
            quantity: number;
            value: number;
          }>;
          trend: Array<{ _id: string; value: number }>;
        }>([
          { $match: approvedMatch },
          {
            $facet: {
              totals: [
                {
                  $group: {
                    _id: null,
                    numberOfRecords: { $sum: 1 },
                    ingredientIds: { $addToSet: '$ingredientId' },
                    totalValue: {
                      $sum: { $multiply: ['$quantity', '$unitCost'] },
                    },
                  },
                },
              ],
              byReason: [
                {
                  $group: {
                    _id: '$reason',
                    count: { $sum: 1 },
                    value: { $sum: { $multiply: ['$quantity', '$unitCost'] } },
                  },
                },
              ],
              byZone: [
                {
                  $group: {
                    _id: '$zoneId',
                    count: { $sum: 1 },
                    value: { $sum: { $multiply: ['$quantity', '$unitCost'] } },
                  },
                },
              ],
              byIngredient: [
                {
                  $group: {
                    _id: '$ingredientId',
                    quantity: { $sum: '$quantity' },
                    value: { $sum: { $multiply: ['$quantity', '$unitCost'] } },
                  },
                },
                { $sort: { value: -1 } },
                { $limit: 10 },
              ],
              trend: [
                {
                  $group: {
                    _id: {
                      $dateToString: BUSINESS_DAY,
                    },
                    value: { $sum: { $multiply: ['$quantity', '$unitCost'] } },
                  },
                },
                { $sort: { _id: 1 } },
              ],
            },
          },
        ]),
        this.wasteModel.countDocuments(pendingMatch),
        findIngredientsWithUnit(this.ingredientModel),
        this.zoneModel.find().select('name').lean(),
      ],
    );

    const ingredientNames = new Map(
      ingredients.map((i) => [i._id.toString(), i.name]),
    );
    const unitNames = new Map(
      ingredients.map((i) => [i._id.toString(), i.baseUnitId?.name ?? '-']),
    );
    const zoneNames = new Map(zones.map((z) => [z._id.toString(), z.name]));
    const totals = facetResult.totals[0] ?? {
      numberOfRecords: 0,
      ingredientIds: [],
      totalValue: 0,
    };

    return {
      totals: {
        numberOfRecords: totals.numberOfRecords,
        ingredientCount: totals.ingredientIds.length,
        totalValue: round2(totals.totalValue),
        pendingCount,
      },
      byReason: facetResult.byReason.map((row) => ({
        reason: row._id,
        count: row.count,
        value: round2(row.value),
      })),
      byZone: facetResult.byZone.map((row) => ({
        zoneId: row._id.toString(),
        zoneName: zoneNames.get(row._id.toString()) ?? '-',
        count: row.count,
        value: round2(row.value),
      })),
      byIngredient: facetResult.byIngredient.map((row) => ({
        ingredientId: row._id.toString(),
        ingredientName: ingredientNames.get(row._id.toString()) ?? '-',
        unit: unitNames.get(row._id.toString()) ?? '-',
        quantity: round2(row.quantity),
        value: round2(row.value),
      })),
      trend: facetResult.trend.map((row) => ({
        date: row._id,
        value: round2(row.value),
      })),
    };
  }
}
