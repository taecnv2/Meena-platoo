import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  addDays,
  businessDate,
  startOfBusinessDate,
} from '../common/utils/business-date.util';
import {
  StockMovement,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import type { Supplier } from '../suppliers/schemas/supplier.schema';
import { SuppliersService } from '../suppliers/suppliers.service';
import { groupDeliveries, type UnbilledDelivery } from './bill-figures.util';
import {
  SupplierBill,
  type SupplierBillDocument,
} from './schemas/supplier-bill.schema';

/** Goods received longer ago than this are no longer offered for a bill. */
const WINDOW_DAYS = 90;

/** Deliveries no bill was recorded for yet. */
@Injectable()
export class UnbilledService {
  constructor(
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    @InjectModel(SupplierBill.name)
    private readonly billModel: Model<SupplierBillDocument>,
    private readonly suppliersService: SuppliersService,
  ) {}

  /**
   * For one supplier, or for every supplier that gives credit: the others are paid on delivery
   * and nobody needs to be told about them.
   */
  async find(supplierId?: string): Promise<UnbilledDelivery[]> {
    const supplierIds = supplierId
      ? [new Types.ObjectId(supplierId)]
      : (
          (await this.suppliersService.findAll()) as Array<
            Supplier & { _id: Types.ObjectId }
          >
        )
          .filter((supplier) => typeof supplier.creditDays === 'number')
          .map((supplier) => supplier._id);
    if (supplierIds.length === 0) {
      return [];
    }
    const since = startOfBusinessDate(addDays(businessDate(), -WINDOW_DAYS));
    const [receipts, bills] = await Promise.all([
      this.movementModel
        .find({
          supplierId: { $in: supplierIds },
          movementType: 'STOCK_IN',
          createdAt: { $gte: since },
        })
        .select('supplierId ingredientId invoiceNo totalCost createdAt')
        .sort({ createdAt: 1 })
        .lean<
          Array<StockMovement & { _id: Types.ObjectId; createdAt: Date }>
        >(),
      // Goods may be billed before or after they arrive by any amount, so not bounded by date.
      this.billModel
        .find({
          supplierId: { $in: supplierIds },
          status: { $ne: 'CANCELLED' },
        })
        .select('receiptIds')
        .lean(),
    ]);
    const billed = new Set(
      bills.flatMap((bill) => bill.receiptIds.map((id) => id.toString())),
    );
    return groupDeliveries(
      receipts
        .filter((row) => !billed.has(row._id.toString()))
        .map((row) => ({
          id: row._id.toString(),
          supplierId: row.supplierId!.toString(),
          ingredientId: row.ingredientId.toString(),
          invoiceNo: row.invoiceNo ?? null,
          receivedOn: businessDate(row.createdAt),
          amount: row.totalCost,
        })),
    );
  }
}
