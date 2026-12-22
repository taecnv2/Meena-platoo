import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { businessYear } from '../common/utils/business-date.util';
import { InjectModel } from '@nestjs/mongoose';
import { QueryFilter, Model, Types } from 'mongoose';
import { buildDateRangeQuery } from '../common/utils/date-range.util';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import { InventoryService } from '../inventory/inventory.service';
import { StockLotsService } from '../inventory/stock-lots.service';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { NotificationsService } from '../notifications/notifications.service';
import {
  ALREADY_HANDLED_MESSAGE,
  saveOrConflict,
} from '../common/utils/save-document.util';
import { CreateWasteDto } from './dto/create-waste.dto';
import { RejectWasteDto } from './dto/reject-waste.dto';
import { WastePhotosService } from './waste-photos.service';
import { Waste, WasteDocument, WasteStatus } from './schemas/waste.schema';

export interface FindWasteFilter {
  zoneIds?: string[];
  status?: WasteStatus;
  ingredientId?: string;
  dateFrom?: string;
  dateTo?: string;
}

const MAX_CODE_RETRIES = 5;

@Injectable()
export class WasteService {
  constructor(
    @InjectModel(Waste.name)
    private readonly wasteModel: Model<WasteDocument>,
    private readonly inventoryService: InventoryService,
    private readonly ingredientsService: IngredientsService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
    private readonly stockLotsService: StockLotsService,
    private readonly wastePhotosService: WastePhotosService,
  ) {}

  findAll(filter: FindWasteFilter): Promise<Waste[]> {
    const query: QueryFilter<WasteDocument> = {};
    if (filter.zoneIds) {
      query.zoneId = { $in: filter.zoneIds };
    }
    if (filter.status) {
      query.status = filter.status;
    }
    if (filter.ingredientId) {
      query.ingredientId = filter.ingredientId;
    }
    const createdAt = buildDateRangeQuery(filter.dateFrom, filter.dateTo);
    if (createdAt) {
      query.createdAt = createdAt;
    }
    return this.wasteModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
  }

  async findById(id: string): Promise<Waste> {
    const waste = await this.wasteModel.findById(id).lean();
    if (!waste) {
      throw new NotFoundException('ไม่พบรายการของเสียนี้');
    }
    return waste;
  }

  async findZoneIdById(id: string, field: string): Promise<string> {
    if (field !== 'zoneId') {
      throw new BadRequestException(`Waste has no zone field "${field}"`);
    }
    const waste = await this.wasteModel.findById(id).select('zoneId').lean();
    if (!waste) {
      throw new NotFoundException('ไม่พบรายการของเสียนี้');
    }
    return waste.zoneId.toString();
  }

  async create(dto: CreateWasteDto, userId: string): Promise<Waste> {
    const resolved = await this.ingredientsService.resolveQuantity(
      dto.ingredientId,
      dto.quantity,
      dto.unitId,
    );
    if (dto.stockLotId) {
      await this.assertLotCanBeDiscarded(
        dto.stockLotId,
        dto,
        resolved.baseQuantity,
      );
    }

    // Saved first: a photo that fails its checks stops the report, and one left without a report
    // is removed by its TTL index.
    const wasteId = new Types.ObjectId();
    if (dto.photo) {
      await this.wastePhotosService.save(wasteId, dto.photo);
    }

    for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt += 1) {
      const code = await this.generateCode();
      try {
        const created = await this.wasteModel.create({
          _id: wasteId,
          code,
          zoneId: dto.zoneId,
          ingredientId: dto.ingredientId,
          quantity: resolved.baseQuantity,
          unit: resolved.baseUnit,
          reason: dto.reason,
          unitCost: resolved.ingredient.defaultCost,
          stockLotId: dto.stockLotId ?? null,
          status: 'PENDING_APPROVAL',
          reportedBy: userId,
          remark: dto.remark ?? null,
          hasPhoto: Boolean(dto.photo),
        });
        const waste = created.toObject();
        await this.auditLogsService.log({
          userId,
          action: 'WASTE_CREATED',
          entity: 'Waste',
          entityId: waste._id.toString(),
          after: {
            code: waste.code,
            zoneId: waste.zoneId,
            ingredientId: waste.ingredientId,
            quantity: waste.quantity,
            unit: waste.unit,
            reason: waste.reason,
          },
        });
        await this.notificationsService.notifyByPermission({
          permissions: [PERMISSION_CODES.WASTE_APPROVE],
          zoneId: dto.zoneId,
          exceptUserId: userId,
          type: 'WASTE_PENDING',
          title: 'มีของเสียรออนุมัติ',
          message: `${waste.code}: ${resolved.ingredient.name}`,
          entity: 'Waste',
          entityId: waste._id.toString(),
        });
        return waste;
      } catch (error) {
        if (!isDuplicateKeyError(error)) {
          throw error;
        }
      }
    }
    throw new ConflictException(
      'ไม่สามารถสร้างเลขที่รายการของเสียได้ กรุณาลองใหม่',
    );
  }

  async approve(id: string, userId: string): Promise<Waste> {
    const waste = await this.wasteModel.findById(id);
    if (!waste) {
      throw new NotFoundException('ไม่พบรายการของเสียนี้');
    }
    if (waste.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('รายการของเสียนี้ไม่อยู่ในสถานะรออนุมัติ');
    }

    const approved = await this.inventoryService.withTransaction(
      async (session) => {
        // Read again with the session: MongoDB may run this more than once.
        const current = await this.wasteModel.findById(id, null, { session });
        if (current?.status !== 'PENDING_APPROVAL') {
          throw new ConflictException(ALREADY_HANDLED_MESSAGE);
        }
        await this.inventoryService.decrement(
          {
            ingredientId: current.ingredientId.toString(),
            zoneId: current.zoneId.toString(),
            quantity: current.quantity,
            unit: current.unit,
            movementType: 'WASTE',
            referenceType: 'WASTE',
            referenceId: current._id.toString(),
            unitCost: current.unitCost,
            performedBy: userId,
            reason: current.reason,
            remark: current.remark,
            preferredLotId: current.stockLotId?.toString() ?? null,
          },
          session,
        );
        current.status = 'APPROVED';
        current.approvedBy = new Types.ObjectId(userId);
        current.approvedAt = new Date();
        await saveOrConflict(current, session);
        return current.toObject();
      },
    );
    await this.logDecision('WASTE_APPROVED', approved, userId);
    await this.notificationsService.create({
      userId: approved.reportedBy.toString(),
      type: 'WASTE_APPROVED',
      title: 'รายการของเสียได้รับการอนุมัติ',
      message: `รายการของเสีย ${approved.code} ได้รับการอนุมัติแล้ว`,
      entity: 'Waste',
      entityId: approved._id.toString(),
    });
    return approved;
  }

  async reject(
    id: string,
    dto: RejectWasteDto,
    userId: string,
  ): Promise<Waste> {
    const waste = await this.wasteModel.findById(id);
    if (!waste) {
      throw new NotFoundException('ไม่พบรายการของเสียนี้');
    }
    if (waste.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('รายการของเสียนี้ไม่อยู่ในสถานะรออนุมัติ');
    }

    waste.status = 'REJECTED';
    waste.rejectedBy = new Types.ObjectId(userId);
    waste.rejectionReason = dto.rejectionReason;
    await saveOrConflict(waste);
    const rejected = waste.toObject();
    await this.logDecision('WASTE_REJECTED', rejected, userId);
    await this.notificationsService.create({
      userId: rejected.reportedBy.toString(),
      type: 'WASTE_REJECTED',
      title: 'รายการของเสียถูกปฏิเสธ',
      message: `รายการของเสีย ${rejected.code} ถูกปฏิเสธ: ${rejected.rejectionReason ?? ''}`,
      entity: 'Waste',
      entityId: rejected._id.toString(),
    });
    return rejected;
  }

  private logDecision(
    action: 'WASTE_APPROVED' | 'WASTE_REJECTED',
    waste: Waste & { _id: Types.ObjectId },
    userId: string,
  ): Promise<void> {
    return this.auditLogsService.log({
      userId,
      action,
      entity: 'Waste',
      entityId: waste._id.toString(),
      before: { status: 'PENDING_APPROVAL' },
      after: {
        code: waste.code,
        zoneId: waste.zoneId,
        ingredientId: waste.ingredientId,
        quantity: waste.quantity,
        unit: waste.unit,
        status: waste.status,
        reason: waste.rejectionReason ?? waste.reason,
      },
    });
  }

  private async assertLotCanBeDiscarded(
    lotId: string,
    dto: CreateWasteDto,
    quantity: number,
  ): Promise<void> {
    const lot = await this.stockLotsService.findById(lotId);
    if (
      lot.zoneId.toString() !== dto.zoneId ||
      lot.ingredientId.toString() !== dto.ingredientId
    ) {
      throw new BadRequestException('ล็อตนี้ไม่ตรงกับวัตถุดิบหรือโซนที่เลือก');
    }
    if (quantity > lot.quantity) {
      throw new BadRequestException(`ล็อตนี้เหลือ ${lot.quantity}`);
    }
    const reported = await this.wasteModel.exists({
      stockLotId: lotId,
      status: 'PENDING_APPROVAL',
    });
    if (reported) {
      throw new ConflictException('ล็อตนี้แจ้งเป็นของเสียแล้ว รออนุมัติอยู่');
    }
  }

  private async generateCode(): Promise<string> {
    const year = businessYear();
    const count = await this.wasteModel.countDocuments({
      code: new RegExp(`^WS-${year}-`),
    });
    return `WS-${year}-${String(count + 1).padStart(4, '0')}`;
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}
