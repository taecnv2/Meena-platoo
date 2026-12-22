import { inZones } from '../../common/utils/zone-access.util';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { round2 } from '../../common/utils/number.util';
import {
  ZoneStock,
  type ZoneStockDocument,
} from '../../inventory/schemas/zone-stock.schema';
import {
  Requisition,
  type RequisitionDocument,
} from '../../requisitions/schemas/requisition.schema';
import {
  StockMovement,
  type StockMovementDocument,
} from '../../stock-movements/schemas/stock-movement.schema';
import { Zone, type ZoneDocument } from '../../zones/schemas/zone.schema';
import { activityRange } from '../report-period.util';
import {
  USAGE_MOVEMENT_TYPES,
  SIGNED_USAGE_COST,
  toMap,
  toCountMap,
} from '../report-queries';

export interface ZoneReportRow {
  zoneId: string;
  zoneName: string;
  /** Different ingredients in stock. Quantities are never summed: ขวด + กก. means nothing. */
  itemCount: number;
  stockValue: number;
  usageValue: number;
  transfersIn: number;
  transfersOut: number;
  requisitionCount: number;
  requisitionValue: number;
}

@Injectable()
export class ZoneReportService {
  constructor(
    @InjectModel(ZoneStock.name)
    private readonly zoneStockModel: Model<ZoneStockDocument>,
    @InjectModel(Zone.name)
    private readonly zoneModel: Model<ZoneDocument>,
    @InjectModel(Requisition.name)
    private readonly requisitionModel: Model<RequisitionDocument>,
    @InjectModel(StockMovement.name)
    private readonly stockMovementModel: Model<StockMovementDocument>,
  ) {}

  async getReport(
    dateFrom?: string,
    dateTo?: string,
    zoneIds?: string[],
  ): Promise<ZoneReportRow[]> {
    const range = activityRange(dateFrom, dateTo);
    const zones = await this.zoneModel.find(inZones(zoneIds, '_id')).lean();

    const [
      stockByZone,
      usageByZone,
      transfersInByZone,
      transfersOutByZone,
      requisitionByZone,
    ] = await Promise.all([
      this.zoneStockModel.aggregate<{
        _id: Types.ObjectId;
        itemCount: number;
        value: number;
      }>([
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
            itemCount: { $sum: { $cond: [{ $gt: ['$quantity', 0] }, 1, 0] } },
            value: {
              $sum: { $multiply: ['$quantity', '$ingredient.defaultCost'] },
            },
          },
        },
      ]),
      this.stockMovementModel.aggregate<{
        _id: Types.ObjectId;
        value: number;
      }>([
        {
          $match: {
            movementType: { $in: USAGE_MOVEMENT_TYPES },
            createdAt: { $gte: range.from, $lte: range.to },
          },
        },
        {
          $group: {
            _id: '$zoneId',
            value: { $sum: SIGNED_USAGE_COST },
          },
        },
      ]),
      this.stockMovementModel.aggregate<{ _id: Types.ObjectId; count: number }>(
        [
          {
            $match: {
              movementType: 'TRANSFER_IN',
              createdAt: { $gte: range.from, $lte: range.to },
            },
          },
          { $group: { _id: '$zoneId', count: { $sum: 1 } } },
        ],
      ),
      this.stockMovementModel.aggregate<{ _id: Types.ObjectId; count: number }>(
        [
          {
            $match: {
              movementType: 'TRANSFER_OUT',
              createdAt: { $gte: range.from, $lte: range.to },
            },
          },
          { $group: { _id: '$zoneId', count: { $sum: 1 } } },
        ],
      ),
      this.requisitionModel.aggregate<{
        _id: Types.ObjectId;
        count: number;
        value: number;
      }>([
        { $match: { createdAt: { $gte: range.from, $lte: range.to } } },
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
      ]),
    ]);

    const stockMap = toMap(stockByZone);
    const usageMap = toMap(usageByZone);
    const transfersInMap = toCountMap(transfersInByZone);
    const transfersOutMap = toCountMap(transfersOutByZone);
    const requisitionMap = toMap(requisitionByZone);

    return zones.map((zone) => {
      const id = zone._id.toString();
      const stock = stockMap.get(id);
      const usage = usageMap.get(id);
      const requisitionRow = requisitionMap.get(id);
      return {
        zoneId: id,
        zoneName: zone.name,
        itemCount: stock?.itemCount ?? 0,
        stockValue: round2(stock?.value ?? 0),
        usageValue: round2(usage?.value ?? 0),
        transfersIn: transfersInMap.get(id) ?? 0,
        transfersOut: transfersOutMap.get(id) ?? 0,
        requisitionCount: requisitionRow?.count ?? 0,
        requisitionValue: round2(requisitionRow?.value ?? 0),
      };
    });
  }
}
