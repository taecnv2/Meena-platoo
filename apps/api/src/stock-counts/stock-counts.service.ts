import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { businessYear } from '../common/utils/business-date.util';
import { InjectModel } from '@nestjs/mongoose';
import { QueryFilter, Model, Types } from 'mongoose';
import { IngredientsService } from '../ingredients/ingredients.service';
import { InventoryService } from '../inventory/inventory.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import { NotificationsService } from '../notifications/notifications.service';
import { RejectStockCountDto } from './dto/reject-stock-count.dto';
import { CreateStockCountDto } from './dto/create-stock-count.dto';
import { StockCount, StockCountDocument } from './schemas/stock-count.schema';

export interface FindStockCountsFilter {
  zoneIds?: string[];
  limit?: number;
}

const MAX_CODE_RETRIES = 5;

@Injectable()
export class StockCountsService {
  constructor(
    @InjectModel(StockCount.name)
    private readonly stockCountModel: Model<StockCountDocument>,
    private readonly inventoryService: InventoryService,
    private readonly ingredientsService: IngredientsService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  findAll(filter: FindStockCountsFilter): Promise<StockCount[]> {
    const query: QueryFilter<StockCountDocument> = {};
    if (filter.zoneIds) {
      query.zoneId = { $in: filter.zoneIds };
    }
    return this.stockCountModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit ?? 200)
      .lean();
  }

  async findById(id: string): Promise<StockCount> {
    const stockCount = await this.stockCountModel.findById(id).lean();
    if (!stockCount) {
      throw new NotFoundException('ไม่พบรายการตรวจนับสต๊อกนี้');
    }
    return stockCount;
  }

  async findZoneIdById(id: string, field: string): Promise<string> {
    if (field !== 'zoneId') {
      throw new BadRequestException(`StockCount has no zone field "${field}"`);
    }
    const stockCount = await this.stockCountModel
      .findById(id)
      .select('zoneId')
      .lean();
    if (!stockCount) {
      throw new NotFoundException('ไม่พบรายการตรวจนับสต๊อกนี้');
    }
    return stockCount.zoneId.toString();
  }

  /**
   * What to count in a zone: everything ever kept there, or only the items that differed when
   * repeating an earlier count. Ids only -- the counter must not see the expected quantity.
   */
  async getSheet(
    zoneId: string,
    recountOf?: string,
  ): Promise<{ ingredientIds: string[] }> {
    if (recountOf) {
      const previous = await this.findById(recountOf);
      if (previous.zoneId.toString() !== zoneId) {
        throw new BadRequestException('รายการตรวจนับเดิมไม่ใช่ของโซนนี้');
      }
      return {
        ingredientIds: previous.items
          .filter((item) => item.difference !== 0)
          .map((item) => item.ingredientId.toString()),
      };
    }
    const balances = await this.inventoryService.findBalances({ zoneId });
    return {
      ingredientIds: balances.map((balance) => balance.ingredientId.toString()),
    };
  }

  async create(dto: CreateStockCountDto, userId: string): Promise<StockCount> {
    const expected = await this.inventoryService.getQuantities(
      dto.zoneId,
      dto.items.map((item) => item.ingredientId),
    );

    const ingredients = await this.ingredientsService.findManyWithUnit(
      dto.items.map((item) => item.ingredientId),
    );
    const items = dto.items.map((item) => {
      const ingredient = ingredients.get(item.ingredientId)!;
      const expectedQuantity = expected.get(item.ingredientId) ?? 0;
      return {
        ingredientId: item.ingredientId,
        expectedQuantity,
        actualQuantity: item.actualQuantity,
        difference: roundQuantity(item.actualQuantity - expectedQuantity),
        unit: ingredient.baseUnitId.code,
      };
    });

    for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt += 1) {
      const code = await this.generateCode();
      try {
        const created = await this.stockCountModel.create({
          code,
          zoneId: dto.zoneId,
          status: 'PENDING_APPROVAL',
          items,
          countedBy: userId,
          recountOf: dto.recountOf ?? null,
        });
        const stockCount = created.toObject();
        const differing = items.filter((item) => item.difference !== 0).length;
        await this.notificationsService.notifyByPermission({
          permissions: [PERMISSION_CODES.STOCK_COUNT_APPROVE],
          zoneId: dto.zoneId,
          exceptUserId: userId,
          type: 'STOCK_COUNT_PENDING',
          title: 'มีผลตรวจนับรออนุมัติ',
          message: `${stockCount.code}: นับ ${items.length} รายการ ไม่ตรง ${differing} รายการ`,
          entity: 'StockCount',
          entityId: stockCount._id.toString(),
        });
        return stockCount;
      } catch (error) {
        if (!isDuplicateKeyError(error)) {
          throw error;
        }
      }
    }
    throw new ConflictException(
      'ไม่สามารถสร้างเลขที่รายการตรวจนับได้ กรุณาลองใหม่',
    );
  }

  async approve(id: string, userId: string): Promise<StockCount> {
    const stockCount = await this.stockCountModel.findById(id);
    if (!stockCount) {
      throw new NotFoundException('ไม่พบรายการตรวจนับสต๊อกนี้');
    }
    if (stockCount.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('รายการตรวจนับนี้ไม่อยู่ในสถานะรออนุมัติ');
    }

    const changed = stockCount.items.filter((item) => item.difference !== 0);
    const ingredients = await this.ingredientsService.findManyWithUnit(
      changed.map((item) => item.ingredientId.toString()),
    );
    const approvedAt = new Date();
    await this.inventoryService.withTransaction(async (session) => {
      // Claimed inside the transaction, so two people approving at once can't adjust stock twice.
      const claimed = await this.stockCountModel.updateOne(
        { _id: stockCount._id, status: 'PENDING_APPROVAL' },
        {
          $set: {
            status: 'APPROVED',
            approvedBy: new Types.ObjectId(userId),
            approvedAt,
          },
        },
        { session },
      );
      if (claimed.modifiedCount !== 1) {
        throw new ConflictException(
          'รายการตรวจนับนี้ถูกจัดการไปแล้ว กรุณาโหลดหน้าใหม่',
        );
      }
      for (const item of changed) {
        const ingredient = ingredients.get(item.ingredientId.toString())!;
        const base = {
          ingredientId: item.ingredientId.toString(),
          zoneId: stockCount.zoneId.toString(),
          unit: item.unit,
          unitCost: ingredient.defaultCost,
          performedBy: userId,
          reason: 'ปรับปรุงจากการตรวจนับสต๊อก',
          referenceType: 'STOCK_COUNT' as const,
          referenceId: stockCount._id.toString(),
        };
        if (item.difference > 0) {
          await this.inventoryService.increment(
            {
              ...base,
              quantity: item.difference,
              movementType: 'ADJUSTMENT_IN',
            },
            session,
          );
        } else {
          await this.inventoryService.decrement(
            {
              ...base,
              quantity: Math.abs(item.difference),
              movementType: 'ADJUSTMENT_OUT',
            },
            session,
          );
        }
      }
    });

    await this.auditLogsService.log({
      userId,
      action: 'STOCK_COUNT_APPROVED',
      entity: 'StockCount',
      entityId: id,
      after: {
        code: stockCount.code,
        adjusted: changed.length,
      },
    });
    if (stockCount.countedBy.toString() !== userId) {
      await this.notificationsService.create({
        userId: stockCount.countedBy.toString(),
        type: 'STOCK_COUNT_APPROVED',
        title: 'ผลตรวจนับได้รับการอนุมัติ',
        message: `${stockCount.code} อนุมัติแล้ว สต๊อกปรับตามที่นับ`,
        entity: 'StockCount',
        entityId: id,
      });
    }
    return this.findById(id);
  }

  /** Turns a count down (stock stays as it was), or sends it back to be counted again. */
  async reject(
    id: string,
    dto: RejectStockCountDto,
    userId: string,
  ): Promise<StockCount> {
    const status = dto.recount ? 'RECOUNT_REQUESTED' : 'REJECTED';
    const reason = dto.reason.trim();
    const updated = await this.stockCountModel
      .findOneAndUpdate(
        { _id: id, status: 'PENDING_APPROVAL' },
        {
          $set: {
            status,
            rejectedBy: new Types.ObjectId(userId),
            rejectedAt: new Date(),
            rejectionReason: reason,
          },
        },
        { returnDocument: 'after' },
      )
      .lean();
    if (!updated) {
      throw new BadRequestException('รายการตรวจนับนี้ไม่อยู่ในสถานะรออนุมัติ');
    }
    await this.auditLogsService.log({
      userId,
      action: 'STOCK_COUNT_REJECTED',
      entity: 'StockCount',
      entityId: id,
      after: { code: updated.code, status, reason },
    });
    await this.notificationsService.create({
      userId: updated.countedBy.toString(),
      type: dto.recount ? 'STOCK_COUNT_RECOUNT' : 'STOCK_COUNT_REJECTED',
      title: dto.recount ? 'ขอให้ตรวจนับใหม่' : 'ผลตรวจนับถูกปฏิเสธ',
      message: `${updated.code}: ${reason}`,
      entity: 'StockCount',
      entityId: id,
    });
    return updated;
  }

  private async generateCode(): Promise<string> {
    const year = businessYear();
    const count = await this.stockCountModel.countDocuments({
      code: new RegExp(`^SC-${year}-`),
    });
    return `SC-${year}-${String(count + 1).padStart(4, '0')}`;
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}
