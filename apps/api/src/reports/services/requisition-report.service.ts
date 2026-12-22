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
  Requisition,
  type RequisitionDocument,
} from '../../requisitions/schemas/requisition.schema';
import { User, type UserDocument } from '../../users/schemas/user.schema';
import { Zone, type ZoneDocument } from '../../zones/schemas/zone.schema';
import { activityRange } from '../report-period.util';
import { BUSINESS_DAY, findIngredientsWithUnit } from '../report-queries';

@Injectable()
export class RequisitionReportService {
  constructor(
    @InjectModel(Ingredient.name)
    private readonly ingredientModel: Model<IngredientDocument>,
    @InjectModel(Zone.name)
    private readonly zoneModel: Model<ZoneDocument>,
    @InjectModel(Requisition.name)
    private readonly requisitionModel: Model<RequisitionDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async getReport(dateFrom?: string, dateTo?: string, zoneIds?: string[]) {
    const range = activityRange(dateFrom, dateTo);
    const match: Record<string, unknown> = {
      createdAt: { $gte: range.from, $lte: range.to },
      ...inZones(zoneIds, 'toZoneId'),
    };

    const [facetResult] = await this.requisitionModel.aggregate<{
      totals: Array<{
        numberOfRequests: number;
        requestedItems: number;
        totalRequestedValue: number;
      }>;
      byIngredient: Array<{
        _id: Types.ObjectId;
        quantity: number;
        value: number;
      }>;
      byZone: Array<{ _id: Types.ObjectId; count: number; value: number }>;
      byUser: Array<{ _id: Types.ObjectId; count: number; value: number }>;
      trend: Array<{ _id: string; count: number }>;
    }>([
      { $match: match },
      {
        $facet: {
          totals: [
            { $unwind: '$items' },
            {
              $group: {
                _id: null,
                numberOfRequests: { $addToSet: '$_id' },
                requestedItems: { $sum: 1 },
                totalRequestedValue: {
                  $sum: {
                    $multiply: ['$items.requestedQuantity', '$items.unitCost'],
                  },
                },
              },
            },
            {
              $project: {
                _id: 0,
                numberOfRequests: { $size: '$numberOfRequests' },
                requestedItems: 1,
                totalRequestedValue: 1,
              },
            },
          ],
          byIngredient: [
            { $unwind: '$items' },
            {
              $group: {
                _id: '$items.ingredientId',
                quantity: { $sum: '$items.requestedQuantity' },
                value: {
                  $sum: {
                    $multiply: ['$items.requestedQuantity', '$items.unitCost'],
                  },
                },
              },
            },
            { $sort: { quantity: -1 } },
            { $limit: 10 },
          ],
          byZone: [
            { $unwind: '$items' },
            {
              $group: {
                _id: '$toZoneId',
                count: { $addToSet: '$_id' },
                value: {
                  $sum: {
                    $multiply: ['$items.requestedQuantity', '$items.unitCost'],
                  },
                },
              },
            },
            { $project: { count: { $size: '$count' }, value: 1 } },
            { $sort: { value: -1 } },
          ],
          byUser: [
            { $unwind: '$items' },
            {
              $group: {
                _id: '$requestedBy',
                count: { $addToSet: '$_id' },
                value: {
                  $sum: {
                    $multiply: ['$items.requestedQuantity', '$items.unitCost'],
                  },
                },
              },
            },
            { $project: { count: { $size: '$count' }, value: 1 } },
            { $sort: { value: -1 } },
          ],
          trend: [
            {
              $group: {
                _id: {
                  $dateToString: BUSINESS_DAY,
                },
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]);

    const [ingredients, zones, users] = await Promise.all([
      findIngredientsWithUnit(this.ingredientModel),
      this.zoneModel.find().select('name').lean(),
      this.userModel.find().select('username').lean(),
    ]);
    const ingredientNames = new Map(
      ingredients.map((i) => [i._id.toString(), i.name]),
    );
    const unitNames = new Map(
      ingredients.map((i) => [i._id.toString(), i.baseUnitId?.name ?? '-']),
    );
    const zoneNames = new Map(zones.map((z) => [z._id.toString(), z.name]));
    const userNames = new Map(users.map((u) => [u._id.toString(), u.username]));

    const totals = facetResult.totals[0] ?? {
      numberOfRequests: 0,
      requestedItems: 0,
      totalRequestedValue: 0,
    };
    const days = Math.max(
      1,
      Math.ceil(
        (range.to.getTime() - range.from.getTime()) / (24 * 60 * 60 * 1000),
      ),
    );

    return {
      numberOfRequests: totals.numberOfRequests,
      requestedItems: totals.requestedItems,
      totalRequestedValue: round2(totals.totalRequestedValue),
      averageRequestsPerDay: round2(totals.numberOfRequests / days),
      topRequestedIngredients: facetResult.byIngredient.map((row) => ({
        ingredientId: row._id.toString(),
        ingredientName: ingredientNames.get(row._id.toString()) ?? '-',
        unit: unitNames.get(row._id.toString()) ?? '-',
        quantity: round2(row.quantity),
        value: round2(row.value),
      })),
      requestsByZone: facetResult.byZone.map((row) => ({
        zoneId: row._id.toString(),
        zoneName: zoneNames.get(row._id.toString()) ?? '-',
        count: row.count,
        value: round2(row.value),
      })),
      requestsByUser: facetResult.byUser.map((row) => ({
        userId: row._id.toString(),
        username: userNames.get(row._id.toString()) ?? '-',
        count: row.count,
        value: round2(row.value),
      })),
      trend: facetResult.trend.map((row) => ({
        date: row._id,
        count: row.count,
      })),
    };
  }
}
