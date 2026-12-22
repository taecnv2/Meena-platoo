import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, PipelineStage } from 'mongoose';
import { round2 } from '../../common/utils/number.util';
import {
  Requisition,
  type RequisitionDocument,
} from '../../requisitions/schemas/requisition.schema';
import {
  IN_MOVEMENT_TYPES,
  StockMovement,
  type StockMovementDocument,
} from '../../stock-movements/schemas/stock-movement.schema';
import {
  comparisonPeriods,
  type ComparisonPeriodType,
  type DateRange,
} from '../report-period.util';
import {
  USAGE_MOVEMENT_TYPES,
  COST_MOVEMENT_TYPES,
  SIGNED_USAGE_COST,
} from '../report-queries';

export const COMPARISON_METRICS = [
  'STOCK_VALUE',
  'PURCHASE',
  'STOCK_USAGE',
  'REQUISITION',
  'WASTE',
  'TRANSFER',
  'ADJUSTMENT',
  'COST',
] as const;

export type ComparisonMetric = (typeof COMPARISON_METRICS)[number];

interface FlowMetrics {
  purchase: number;
  stockUsage: number;
  waste: number;
  transfer: number;
  adjustment: number;
  cost: number;
  stockValueChange: number;
}

@Injectable()
export class ComparisonReportService {
  constructor(
    @InjectModel(Requisition.name)
    private readonly requisitionModel: Model<RequisitionDocument>,
    @InjectModel(StockMovement.name)
    private readonly stockMovementModel: Model<StockMovementDocument>,
  ) {}

  async getReport(
    periodType: ComparisonPeriodType,
    dateFrom?: string,
    dateTo?: string,
  ) {
    const { current, previous } = comparisonPeriods(
      periodType,
      dateFrom,
      dateTo,
    );

    const [currentFlow, previousFlow, currentRequisition, previousRequisition] =
      await Promise.all([
        this.getFlowMetrics(current),
        this.getFlowMetrics(previous),
        this.getRequisitionValue(current),
        this.getRequisitionValue(previous),
      ]);

    const currentValues: Record<ComparisonMetric, number> = {
      STOCK_VALUE: currentFlow.stockValueChange,
      PURCHASE: currentFlow.purchase,
      STOCK_USAGE: currentFlow.stockUsage,
      REQUISITION: currentRequisition,
      WASTE: currentFlow.waste,
      TRANSFER: currentFlow.transfer,
      ADJUSTMENT: currentFlow.adjustment,
      COST: currentFlow.cost,
    };
    const previousValues: Record<ComparisonMetric, number> = {
      STOCK_VALUE: previousFlow.stockValueChange,
      PURCHASE: previousFlow.purchase,
      STOCK_USAGE: previousFlow.stockUsage,
      REQUISITION: previousRequisition,
      WASTE: previousFlow.waste,
      TRANSFER: previousFlow.transfer,
      ADJUSTMENT: previousFlow.adjustment,
      COST: previousFlow.cost,
    };

    return {
      current: { from: current.from, to: current.to },
      previous: { from: previous.from, to: previous.to },
      metrics: COMPARISON_METRICS.map((metric) => {
        const currentValue = round2(currentValues[metric]);
        const previousValue = round2(previousValues[metric]);
        const difference = round2(currentValue - previousValue);
        const percentageChange =
          previousValue === 0
            ? currentValue === 0
              ? 0
              : 100
            : round2((difference / previousValue) * 100);
        return {
          metric,
          currentValue,
          previousValue,
          difference,
          percentageChange,
        };
      }),
    };
  }

  private async getFlowMetrics(range: DateRange): Promise<FlowMetrics> {
    const match = { createdAt: { $gte: range.from, $lte: range.to } };
    const pipeline: PipelineStage[] = [
      { $match: match },
      {
        $facet: {
          purchase: [
            {
              $match: {
                referenceType: 'PURCHASE_ORDER',
                movementType: 'STOCK_IN',
              },
            },
            { $group: { _id: null, total: { $sum: '$totalCost' } } },
          ],
          stockUsage: [
            { $match: { movementType: { $in: USAGE_MOVEMENT_TYPES } } },
            { $group: { _id: null, total: { $sum: SIGNED_USAGE_COST } } },
          ],
          waste: [
            { $match: { movementType: 'WASTE' } },
            { $group: { _id: null, total: { $sum: '$totalCost' } } },
          ],
          transfer: [
            { $match: { movementType: 'TRANSFER_OUT' } },
            { $group: { _id: null, total: { $sum: '$totalCost' } } },
          ],
          adjustment: [
            {
              $match: {
                movementType: { $in: ['ADJUSTMENT_IN', 'ADJUSTMENT_OUT'] },
              },
            },
            { $group: { _id: null, total: { $sum: '$totalCost' } } },
          ],
          cost: [
            {
              $match: {
                movementType: { $in: COST_MOVEMENT_TYPES },
              },
            },
            { $group: { _id: null, total: { $sum: SIGNED_USAGE_COST } } },
          ],
          // Net change in stock value during the period (all IN types add, all OUT types
          // subtract). Deliberately built only from movements' own totalCost snapshots --
          // never from ingredient.defaultCost -- so it stays correct even after ingredient
          // costs are edited later; a reconstruction that mixed historical movement costs
          // with today's defaultCost produced wildly wrong figures.
          stockValueChange: [
            {
              $group: {
                _id: null,
                total: {
                  $sum: {
                    $cond: [
                      {
                        $in: ['$movementType', IN_MOVEMENT_TYPES],
                      },
                      '$totalCost',
                      { $multiply: ['$totalCost', -1] },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    ];
    const [result] = await this.stockMovementModel.aggregate<{
      purchase: Array<{ total: number }>;
      stockUsage: Array<{ total: number }>;
      waste: Array<{ total: number }>;
      transfer: Array<{ total: number }>;
      adjustment: Array<{ total: number }>;
      cost: Array<{ total: number }>;
      stockValueChange: Array<{ total: number }>;
    }>(pipeline);

    return {
      purchase: result.purchase[0]?.total ?? 0,
      stockUsage: result.stockUsage[0]?.total ?? 0,
      waste: result.waste[0]?.total ?? 0,
      transfer: result.transfer[0]?.total ?? 0,
      adjustment: result.adjustment[0]?.total ?? 0,
      cost: result.cost[0]?.total ?? 0,
      stockValueChange: result.stockValueChange[0]?.total ?? 0,
    };
  }

  private async getRequisitionValue(range: DateRange): Promise<number> {
    const [result] = await this.requisitionModel.aggregate<{ total: number }>([
      { $match: { createdAt: { $gte: range.from, $lte: range.to } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $multiply: ['$items.requestedQuantity', '$items.unitCost'],
            },
          },
        },
      },
    ]);
    return result?.total ?? 0;
  }
}
