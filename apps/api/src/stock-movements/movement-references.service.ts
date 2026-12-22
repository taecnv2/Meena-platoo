import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  ProductionBatch,
  type ProductionBatchDocument,
} from '../production/schemas/production-batch.schema';
import {
  PurchaseOrder,
  type PurchaseOrderDocument,
} from '../purchasing/schemas/purchase-order.schema';
import {
  Requisition,
  type RequisitionDocument,
} from '../requisitions/schemas/requisition.schema';
import {
  SalesDay,
  type SalesDayDocument,
} from '../sales/schemas/sales-day.schema';
import {
  StockCount,
  type StockCountDocument,
} from '../stock-counts/schemas/stock-count.schema';
import {
  Transfer,
  type TransferDocument,
} from '../transfers/schemas/transfer.schema';
import { Waste, type WasteDocument } from '../waste/schemas/waste.schema';
import type { StockMovement } from './schemas/stock-movement.schema';

export type MovementDocumentType =
  | 'PURCHASE_ORDER'
  | 'REQUISITION'
  | 'STOCK_COUNT'
  | 'WASTE'
  | 'PRODUCTION'
  | 'SALES';

/** The document behind a movement, by the number people know it by. */
export interface MovementDocument {
  type: MovementDocumentType;
  id: string;
  /** Document number; the business date ('YYYY-MM-DD') for a sales day. */
  code: string;
}

type Referenced = Pick<StockMovement, 'referenceType' | 'referenceId'>;
type Numbered = { _id: Types.ObjectId; code: string };

/** Finds the documents of a list of movements, one query per kind of document. */
@Injectable()
export class MovementReferencesService {
  constructor(
    @InjectModel(PurchaseOrder.name)
    private readonly purchaseOrderModel: Model<PurchaseOrderDocument>,
    @InjectModel(Requisition.name)
    private readonly requisitionModel: Model<RequisitionDocument>,
    @InjectModel(StockCount.name)
    private readonly stockCountModel: Model<StockCountDocument>,
    @InjectModel(Waste.name)
    private readonly wasteModel: Model<WasteDocument>,
    @InjectModel(ProductionBatch.name)
    private readonly productionModel: Model<ProductionBatchDocument>,
    @InjectModel(SalesDay.name)
    private readonly salesDayModel: Model<SalesDayDocument>,
    @InjectModel(Transfer.name)
    private readonly transferModel: Model<TransferDocument>,
  ) {}

  /** Adds `document` to each movement; null for manual entries and direct transfers. */
  async attach<T extends Referenced>(
    movements: T[],
  ): Promise<Array<T & { document: MovementDocument | null }>> {
    const idsOf = (type: Referenced['referenceType']) => [
      ...new Set(
        movements
          .filter((row) => row.referenceType === type && row.referenceId)
          .map((row) => row.referenceId!.toString()),
      ),
    ];
    const byCode = async (
      type: MovementDocumentType & Referenced['referenceType'],
      find: (ids: string[]) => Promise<Numbered[]>,
    ): Promise<Array<[string, MovementDocument]>> => {
      const ids = idsOf(type);
      const rows = ids.length > 0 ? await find(ids) : [];
      return rows.map((row) => {
        const id = row._id.toString();
        return [`${type}:${id}`, { type, id, code: row.code }];
      });
    };
    const found = await Promise.all([
      byCode('PURCHASE_ORDER', (ids) =>
        this.purchaseOrderModel
          .find({ _id: { $in: ids } })
          .select('code')
          .lean<Numbered[]>(),
      ),
      byCode('STOCK_COUNT', (ids) =>
        this.stockCountModel
          .find({ _id: { $in: ids } })
          .select('code')
          .lean<Numbered[]>(),
      ),
      byCode('WASTE', (ids) =>
        this.wasteModel
          .find({ _id: { $in: ids } })
          .select('code')
          .lean<Numbered[]>(),
      ),
      byCode('PRODUCTION', (ids) =>
        this.productionModel
          .find({ _id: { $in: ids } })
          .select('code')
          .lean<Numbered[]>(),
      ),
      byCode('SALES', async (ids) => {
        const days = await this.salesDayModel
          .find({ _id: { $in: ids } })
          .select('date')
          .lean<Array<{ _id: Types.ObjectId; date: string }>>();
        return days.map((day) => ({ _id: day._id, code: day.date }));
      }),
      this.findRequisitions(idsOf('TRANSFER')),
    ]);
    const documents = new Map(found.flat());
    return movements.map((row) => ({
      ...row,
      document:
        documents.get(
          `${row.referenceType}:${row.referenceId?.toString() ?? ''}`,
        ) ?? null,
    }));
  }

  /** A transfer has no number of its own: people know it by the requisition it fulfilled. */
  private async findRequisitions(
    transferIds: string[],
  ): Promise<Array<[string, MovementDocument]>> {
    if (transferIds.length === 0) {
      return [];
    }
    const transfers = await this.transferModel
      .find({ _id: { $in: transferIds }, requisitionId: { $ne: null } })
      .select('requisitionId')
      .lean<Array<{ _id: Types.ObjectId; requisitionId: Types.ObjectId }>>();
    const requisitions = await this.requisitionModel
      .find({ _id: { $in: transfers.map((row) => row.requisitionId) } })
      .select('code')
      .lean<Numbered[]>();
    const codeById = new Map(
      requisitions.map((row) => [row._id.toString(), row.code]),
    );
    return transfers.flatMap((row): Array<[string, MovementDocument]> => {
      const id = row.requisitionId.toString();
      const code = codeById.get(id);
      return code
        ? [
            [
              `TRANSFER:${row._id.toString()}`,
              { type: 'REQUISITION', id, code },
            ],
          ]
        : [];
    });
  }
}
