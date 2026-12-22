import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, QueryFilter, Model, Types } from 'mongoose';
import { buildDateRangeQuery } from '../common/utils/date-range.util';
import {
  MovementLot,
  MovementType,
  ReferenceType,
  StockMovement,
  StockMovementDocument,
} from './schemas/stock-movement.schema';

export interface RecordMovementInput {
  ingredientId: string;
  zoneId: string;
  quantity: number;
  unit: string;
  movementType: MovementType;
  referenceType: ReferenceType;
  referenceId: string | null;
  unitCost: number;
  totalCost: number;
  performedBy: string;
  reason?: string | null;
  remark?: string | null;
  inputQuantity?: number | null;
  inputUnit?: string | null;
  weight?: number | null;
  supplierId?: string | null;
  invoiceNo?: string | null;
  lots?: MovementLot[];
}

export interface FindMovementsFilter {
  ingredientId?: string;
  zoneId?: string;
  zoneIds?: string[];
  movementType?: MovementType;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

@Injectable()
export class StockMovementsService {
  constructor(
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
  ) {}

  async record(
    input: RecordMovementInput,
    session?: ClientSession,
  ): Promise<StockMovement> {
    const [doc] = await this.movementModel.create(
      [
        {
          ingredientId: input.ingredientId,
          zoneId: input.zoneId,
          quantity: input.quantity,
          unit: input.unit,
          movementType: input.movementType,
          referenceType: input.referenceType,
          referenceId: input.referenceId,
          unitCost: input.unitCost,
          totalCost: input.totalCost,
          performedBy: input.performedBy,
          reason: input.reason ?? null,
          remark: input.remark ?? null,
          inputQuantity: input.inputQuantity ?? null,
          inputUnit: input.inputUnit ?? null,
          weight: input.weight ?? null,
          supplierId: input.supplierId ?? null,
          invoiceNo: input.invoiceNo ?? null,
          ...(input.lots?.length ? { lots: input.lots } : {}),
        },
      ],
      { session },
    );
    return doc.toObject();
  }

  /** Baht value of each transfer, from the cost recorded when the goods moved. */
  async sumTransferCosts(
    transferIds: Types.ObjectId[],
  ): Promise<Map<string, number>> {
    const rows = await this.movementModel.aggregate<{
      _id: Types.ObjectId;
      cost: number;
    }>([
      {
        $match: {
          referenceId: { $in: transferIds },
          referenceType: 'TRANSFER',
          // The incoming half repeats the same goods.
          movementType: 'TRANSFER_OUT',
        },
      },
      { $group: { _id: '$referenceId', cost: { $sum: '$totalCost' } } },
    ]);
    return new Map(
      rows.map((row) => [row._id.toString(), Math.round(row.cost * 100) / 100]),
    );
  }

  findAll(filter: FindMovementsFilter): Promise<StockMovement[]> {
    const query: QueryFilter<StockMovementDocument> = {};
    if (filter.ingredientId) {
      query.ingredientId = filter.ingredientId;
    }
    if (filter.zoneId) {
      query.zoneId = filter.zoneId;
    } else if (filter.zoneIds) {
      query.zoneId = { $in: filter.zoneIds };
    }
    if (filter.movementType) {
      query.movementType = filter.movementType;
    }
    const createdAt = buildDateRangeQuery(filter.dateFrom, filter.dateTo);
    if (createdAt) {
      query.createdAt = createdAt;
    }
    return this.movementModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit ?? 200)
      .lean();
  }
}
