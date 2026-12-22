import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { round2 } from '../../common/utils/number.util';
import { resolveStockStatus } from '../../common/utils/stock-status.util';
import {
  Ingredient,
  type IngredientDocument,
} from '../../ingredients/schemas/ingredient.schema';
import {
  ZoneStock,
  type ZoneStockDocument,
} from '../../inventory/schemas/zone-stock.schema';
import {
  IN_MOVEMENT_TYPES,
  OUT_MOVEMENT_TYPES,
  StockMovement,
  type StockMovementDocument,
} from '../../stock-movements/schemas/stock-movement.schema';
import { activityRange } from '../report-period.util';
import { toMap } from '../report-queries';

export interface InventoryReportRow {
  ingredientId: string;
  ingredientName: string;
  unit: string;
  totalQuantity: number;
  totalValue: number;
  minimumStock: number;
  maximumStock: number;
  stockStatus: 'OUT_OF_STOCK' | 'LOW_STOCK' | 'NORMAL';
  movementInQuantity: number;
  movementInValue: number;
  movementOutQuantity: number;
  movementOutValue: number;
}

@Injectable()
export class InventoryReportService {
  constructor(
    @InjectModel(ZoneStock.name)
    private readonly zoneStockModel: Model<ZoneStockDocument>,
    @InjectModel(Ingredient.name)
    private readonly ingredientModel: Model<IngredientDocument>,
    @InjectModel(StockMovement.name)
    private readonly stockMovementModel: Model<StockMovementDocument>,
  ) {}

  async getReport(
    dateFrom?: string,
    dateTo?: string,
    zoneId?: string,
  ): Promise<InventoryReportRow[]> {
    const range = activityRange(dateFrom, dateTo);
    const stockMatch: Record<string, unknown> = {};
    const movementZoneFilter: Record<string, unknown> = {};
    if (zoneId) {
      const zoneObjectId = new Types.ObjectId(zoneId);
      stockMatch.zoneId = zoneObjectId;
      movementZoneFilter.zoneId = zoneObjectId;
    }

    const [
      stockByIngredient,
      movementInByIngredient,
      movementOutByIngredient,
      ingredients,
    ] = await Promise.all([
      this.zoneStockModel.aggregate<{
        _id: Types.ObjectId;
        quantity: number;
        value: number;
      }>([
        { $match: stockMatch },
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
            _id: '$ingredientId',
            quantity: { $sum: '$quantity' },
            value: {
              $sum: { $multiply: ['$quantity', '$ingredient.defaultCost'] },
            },
          },
        },
      ]),
      this.stockMovementModel.aggregate<{
        _id: Types.ObjectId;
        quantity: number;
        value: number;
      }>([
        {
          $match: {
            movementType: { $in: IN_MOVEMENT_TYPES },
            createdAt: { $gte: range.from, $lte: range.to },
            ...movementZoneFilter,
          },
        },
        {
          $group: {
            _id: '$ingredientId',
            quantity: { $sum: '$quantity' },
            value: { $sum: '$totalCost' },
          },
        },
      ]),
      this.stockMovementModel.aggregate<{
        _id: Types.ObjectId;
        quantity: number;
        value: number;
      }>([
        {
          $match: {
            movementType: {
              $in: OUT_MOVEMENT_TYPES,
            },
            createdAt: { $gte: range.from, $lte: range.to },
            ...movementZoneFilter,
          },
        },
        {
          $group: {
            _id: '$ingredientId',
            quantity: { $sum: '$quantity' },
            value: { $sum: '$totalCost' },
          },
        },
      ]),
      this.ingredientModel
        .find({ status: 'ACTIVE' })
        .populate<{
          baseUnitId: { code: string; name: string } | null;
        }>('baseUnitId', 'code name')
        .lean(),
    ]);

    const stockMap = toMap(stockByIngredient);
    const movementInMap = toMap(movementInByIngredient);
    const movementOutMap = toMap(movementOutByIngredient);

    return ingredients.map((ingredient) => {
      const id = ingredient._id.toString();
      const stock = stockMap.get(id);
      const movementIn = movementInMap.get(id);
      const movementOut = movementOutMap.get(id);
      const totalQuantity = round2(stock?.quantity ?? 0);
      const stockStatus = resolveStockStatus(
        totalQuantity,
        ingredient.minimumStock,
      );
      return {
        ingredientId: id,
        ingredientName: ingredient.name,
        // Thai unit name for people reading the report and its CSV/PDF export.
        unit: ingredient.baseUnitId?.name ?? ingredient.baseUnitId?.code ?? '-',
        totalQuantity,
        totalValue: round2(stock?.value ?? 0),
        minimumStock: ingredient.minimumStock,
        maximumStock: ingredient.maximumStock,
        stockStatus,
        movementInQuantity: round2(movementIn?.quantity ?? 0),
        movementInValue: round2(movementIn?.value ?? 0),
        movementOutQuantity: round2(movementOut?.quantity ?? 0),
        movementOutValue: round2(movementOut?.value ?? 0),
      };
    });
  }
}
