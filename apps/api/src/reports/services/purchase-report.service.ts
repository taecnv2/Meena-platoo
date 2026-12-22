import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { round2 } from '../../common/utils/number.util';
import {
  Ingredient,
  type IngredientDocument,
} from '../../ingredients/schemas/ingredient.schema';
import {
  PurchaseOrder,
  type PurchaseOrderDocument,
} from '../../purchasing/schemas/purchase-order.schema';
import {
  StockMovement,
  type StockMovementDocument,
} from '../../stock-movements/schemas/stock-movement.schema';
import {
  Supplier,
  type SupplierDocument,
} from '../../suppliers/schemas/supplier.schema';
import { activityRange } from '../report-period.util';
import { BUSINESS_DAY, findIngredientsWithUnit } from '../report-queries';

export interface PurchaseReportSupplierRow {
  supplierId: string;
  supplierName: string;
  count: number;
  value: number;
}

export interface PurchaseReportIngredientRow {
  ingredientId: string;
  ingredientName: string;
  /** Thai base-unit name for `quantity`. */
  unit: string;
  quantity: number;
  value: number;
}

export interface PurchaseReport {
  totals: {
    numberOfOrders: number;
    totalOrderedValue: number;
    totalReceivedValue: number;
  };
  bySupplier: PurchaseReportSupplierRow[];
  byIngredient: PurchaseReportIngredientRow[];
  trend: Array<{ date: string; value: number }>;
}

@Injectable()
export class PurchaseReportService {
  constructor(
    @InjectModel(Ingredient.name)
    private readonly ingredientModel: Model<IngredientDocument>,
    @InjectModel(StockMovement.name)
    private readonly stockMovementModel: Model<StockMovementDocument>,
    @InjectModel(PurchaseOrder.name)
    private readonly purchaseOrderModel: Model<PurchaseOrderDocument>,
    @InjectModel(Supplier.name)
    private readonly supplierModel: Model<SupplierDocument>,
  ) {}

  async getReport(
    dateFrom?: string,
    dateTo?: string,
    supplierId?: string,
  ): Promise<PurchaseReport> {
    const range = activityRange(dateFrom, dateTo);
    const orderMatch: Record<string, unknown> = {
      createdAt: { $gte: range.from, $lte: range.to },
      status: { $nin: ['CANCELLED', 'REJECTED'] },
    };
    if (supplierId) {
      orderMatch.supplierId = new Types.ObjectId(supplierId);
    }

    const movementMatch: Record<string, unknown> = {
      referenceType: 'PURCHASE_ORDER',
      movementType: 'STOCK_IN',
      createdAt: { $gte: range.from, $lte: range.to },
    };
    if (supplierId) {
      const supplierOrders = await this.purchaseOrderModel
        .find({ supplierId: new Types.ObjectId(supplierId) })
        .select('_id')
        .lean();
      movementMatch.referenceId = { $in: supplierOrders.map((o) => o._id) };
    }

    const [[facetResult], receivedResult, trendResult, ingredients, suppliers] =
      await Promise.all([
        this.purchaseOrderModel.aggregate<{
          totals: Array<{ numberOfOrders: number; totalOrderedValue: number }>;
          bySupplier: Array<{
            _id: Types.ObjectId;
            count: number;
            value: number;
          }>;
          byIngredient: Array<{
            _id: Types.ObjectId;
            quantity: number;
            value: number;
          }>;
        }>([
          { $match: orderMatch },
          {
            $facet: {
              totals: [
                { $unwind: '$items' },
                {
                  $group: {
                    _id: null,
                    numberOfOrders: { $addToSet: '$_id' },
                    totalOrderedValue: {
                      $sum: {
                        $multiply: [
                          '$items.orderedQuantity',
                          '$items.unitCost',
                        ],
                      },
                    },
                  },
                },
                {
                  $project: {
                    _id: 0,
                    numberOfOrders: { $size: '$numberOfOrders' },
                    totalOrderedValue: 1,
                  },
                },
              ],
              bySupplier: [
                { $unwind: '$items' },
                {
                  $group: {
                    _id: '$supplierId',
                    count: { $addToSet: '$_id' },
                    value: {
                      $sum: {
                        $multiply: [
                          '$items.orderedQuantity',
                          '$items.unitCost',
                        ],
                      },
                    },
                  },
                },
                { $project: { count: { $size: '$count' }, value: 1 } },
                { $sort: { value: -1 } },
              ],
              byIngredient: [
                { $unwind: '$items' },
                {
                  $group: {
                    _id: '$items.ingredientId',
                    quantity: {
                      $sum: {
                        $multiply: [
                          '$items.orderedQuantity',
                          { $ifNull: ['$items.conversionFactor', 1] },
                        ],
                      },
                    },
                    value: {
                      $sum: {
                        $multiply: [
                          '$items.orderedQuantity',
                          '$items.unitCost',
                        ],
                      },
                    },
                  },
                },
                { $sort: { value: -1 } },
                { $limit: 10 },
              ],
            },
          },
        ]),
        this.stockMovementModel.aggregate<{ total: number }>([
          { $match: movementMatch },
          { $group: { _id: null, total: { $sum: '$totalCost' } } },
        ]),
        this.stockMovementModel.aggregate<{ _id: string; value: number }>([
          { $match: movementMatch },
          {
            $group: {
              _id: {
                $dateToString: BUSINESS_DAY,
              },
              value: { $sum: '$totalCost' },
            },
          },
          { $sort: { _id: 1 } },
        ]),
        findIngredientsWithUnit(this.ingredientModel),
        this.supplierModel.find().select('name').lean(),
      ]);

    const ingredientNames = new Map(
      ingredients.map((i) => [i._id.toString(), i.name]),
    );
    const unitNames = new Map(
      ingredients.map((i) => [i._id.toString(), i.baseUnitId?.name ?? '-']),
    );
    const supplierNames = new Map(
      suppliers.map((s) => [s._id.toString(), s.name]),
    );
    const totals = facetResult.totals[0] ?? {
      numberOfOrders: 0,
      totalOrderedValue: 0,
    };

    return {
      totals: {
        numberOfOrders: totals.numberOfOrders,
        totalOrderedValue: round2(totals.totalOrderedValue),
        totalReceivedValue: round2(receivedResult[0]?.total ?? 0),
      },
      bySupplier: facetResult.bySupplier.map((row) => ({
        supplierId: row._id.toString(),
        supplierName: supplierNames.get(row._id.toString()) ?? '-',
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
      trend: trendResult.map((row) => ({
        date: row._id,
        value: round2(row.value),
      })),
    };
  }
}
