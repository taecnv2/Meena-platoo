import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, QueryFilter, Model, Types } from 'mongoose';
import { buildDateRangeQuery } from '../common/utils/date-range.util';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import { InventoryService } from '../inventory/inventory.service';
import { StockMovementsService } from '../stock-movements/stock-movements.service';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { Transfer, TransferDocument } from './schemas/transfer.schema';

export interface ExecuteTransferInput {
  fromZoneId: string;
  toZoneId: string;
  items: Array<{ ingredientId: string; quantity: number; unitId?: string }>;
  requisitionId: string | null;
  performedBy: string;
  /** Written on both movements, e.g. why a requisition was reversed. */
  remark?: string | null;
}

export interface FindTransfersFilter {
  zoneIds?: string[];
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

/** `totalCost` in baht; 0 when the goods had no price yet. */
export type TransferWithCost = Transfer & { totalCost: number };

@Injectable()
export class TransfersService {
  constructor(
    @InjectModel(Transfer.name)
    private readonly transferModel: Model<TransferDocument>,
    private readonly inventoryService: InventoryService,
    private readonly ingredientsService: IngredientsService,
    private readonly auditLogsService: AuditLogsService,
    private readonly stockMovementsService: StockMovementsService,
  ) {}

  async findAll(filter: FindTransfersFilter): Promise<TransferWithCost[]> {
    const query: QueryFilter<TransferDocument> = {};
    if (filter.zoneIds) {
      query.$or = [
        { fromZoneId: { $in: filter.zoneIds } },
        { toZoneId: { $in: filter.zoneIds } },
      ];
    }
    const createdAt = buildDateRangeQuery(filter.dateFrom, filter.dateTo);
    if (createdAt) {
      query.createdAt = createdAt;
    }
    const transfers = await this.transferModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit ?? 200)
      .lean();
    const costs = await this.stockMovementsService.sumTransferCosts(
      transfers.map((transfer) => transfer._id),
    );
    return transfers.map((transfer) => ({
      ...transfer,
      totalCost: costs.get(transfer._id.toString()) ?? 0,
    }));
  }

  async findById(id: string): Promise<Transfer> {
    const transfer = await this.transferModel.findById(id).lean();
    if (!transfer) {
      throw new NotFoundException('ไม่พบการโอนสินค้านี้');
    }
    return transfer;
  }

  async findZoneIdById(id: string, field: string): Promise<string> {
    const transfer = await this.transferModel.findById(id).select(field).lean();
    if (!transfer) {
      throw new NotFoundException('ไม่พบการโอนสินค้านี้');
    }
    const zoneId =
      field === 'toZoneId' ? transfer.toZoneId : transfer.fromZoneId;
    return zoneId.toString();
  }

  createDirectTransfer(
    dto: CreateTransferDto,
    userId: string,
  ): Promise<Transfer> {
    if (dto.fromZoneId === dto.toZoneId) {
      throw new BadRequestException('โซนต้นทางและปลายทางต้องไม่ใช่โซนเดียวกัน');
    }
    return this.executeTransfer({
      fromZoneId: dto.fromZoneId,
      toZoneId: dto.toZoneId,
      items: dto.items,
      requisitionId: null,
      performedBy: userId,
    });
  }

  /** Creates + completes a transfer atomically. Called directly, and internally by RequisitionsService.fulfill(). */
  async executeTransfer(
    input: ExecuteTransferInput,
    /** Runs inside the same transaction after the stock moved (e.g. flip the requisition's status). */
    inSameTransaction?: (
      session: ClientSession,
      transfer: Transfer & { _id: Types.ObjectId },
    ) => Promise<void>,
  ): Promise<Transfer> {
    const resolvedItems = await Promise.all(
      input.items.map(async (item) => {
        const resolved = await this.ingredientsService.resolveQuantity(
          item.ingredientId,
          item.quantity,
          item.unitId,
        );
        return {
          ingredientId: item.ingredientId,
          quantity: resolved.baseQuantity,
          unit: resolved.baseUnit,
          unitCost: resolved.ingredient.defaultCost,
          inputQuantity: resolved.inputQuantity,
          inputUnit: resolved.inputUnit,
        };
      }),
    );

    return this.inventoryService
      .withTransaction(async (session: ClientSession) => {
        const [transferDoc] = await this.transferModel.create(
          [
            {
              fromZoneId: input.fromZoneId,
              toZoneId: input.toZoneId,
              status: 'PENDING',
              items: resolvedItems.map(({ ingredientId, quantity, unit }) => ({
                ingredientId,
                quantity,
                unit,
              })),
              requisitionId: input.requisitionId,
              performedBy: input.performedBy,
              completedAt: null,
            },
          ],
          { session },
        );
        const referenceId = transferDoc._id.toString();

        for (const item of resolvedItems) {
          const taken = await this.inventoryService.decrement(
            {
              ingredientId: item.ingredientId,
              zoneId: input.fromZoneId,
              quantity: item.quantity,
              unit: item.unit,
              movementType: 'TRANSFER_OUT',
              referenceType: 'TRANSFER',
              referenceId,
              unitCost: item.unitCost,
              performedBy: input.performedBy,
              inputQuantity: item.inputQuantity,
              inputUnit: item.inputUnit,
              remark: input.remark ?? null,
            },
            session,
          );
          await this.inventoryService.increment(
            {
              ingredientId: item.ingredientId,
              zoneId: input.toZoneId,
              quantity: item.quantity,
              unit: item.unit,
              // The goods keep their expiry dates in the new zone.
              lots: taken.lots ?? [],
              movementType: 'TRANSFER_IN',
              referenceType: 'TRANSFER',
              referenceId,
              unitCost: item.unitCost,
              performedBy: input.performedBy,
              inputQuantity: item.inputQuantity,
              inputUnit: item.inputUnit,
              remark: input.remark ?? null,
            },
            session,
          );
        }

        transferDoc.status = 'COMPLETED';
        transferDoc.completedAt = new Date();
        await transferDoc.save({ session });
        if (inSameTransaction) {
          await inSameTransaction(session, transferDoc.toObject());
        }

        return transferDoc.toObject();
      })
      .then(async (transfer) => {
        await this.auditLogsService.log({
          userId: input.performedBy,
          action: 'TRANSFER_COMPLETED',
          entity: 'Transfer',
          entityId: transfer._id.toString(),
          after: {
            fromZoneId: transfer.fromZoneId,
            toZoneId: transfer.toZoneId,
            items: transfer.items,
          },
        });
        return transfer;
      });
  }
}
