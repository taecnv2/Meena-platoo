import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { businessYear } from '../common/utils/business-date.util';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, QueryFilter, Model, Types } from 'mongoose';
import { buildDateRangeQuery } from '../common/utils/date-range.util';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { InventoryService } from '../inventory/inventory.service';
import { NotificationsService } from '../notifications/notifications.service';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import { TransfersService } from '../transfers/transfers.service';
import { ZonesService } from '../zones/zones.service';
import { ApproveRequisitionDto } from './dto/approve-requisition.dto';
import {
  ALREADY_HANDLED_MESSAGE,
  saveOrConflict,
} from '../common/utils/save-document.util';
import { CreateRequisitionDto } from './dto/create-requisition.dto';
import { FulfillRequisitionDto } from './dto/fulfill-requisition.dto';
import { RejectRequisitionDto } from './dto/reject-requisition.dto';
import { ReverseRequisitionDto } from './dto/reverse-requisition.dto';
import {
  Requisition,
  RequisitionDocument,
  RequisitionStatus,
} from './schemas/requisition.schema';

export interface FindRequisitionsFilter {
  zoneIds?: string[];
  status?: RequisitionStatus;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

export interface RequisitionAvailability {
  ingredientId: string;
  /** On hand in the source zone, base unit. */
  available: number;
  /** On hand in the requesting zone, so the approver can judge the need. */
  requesterQuantity: number;
  /** Already approved for other requisitions from that zone but not handed over yet. */
  reserved: number;
}

const MAX_CODE_RETRIES = 5;

@Injectable()
export class RequisitionsService {
  constructor(
    @InjectModel(Requisition.name)
    private readonly requisitionModel: Model<RequisitionDocument>,
    private readonly ingredientsService: IngredientsService,
    private readonly transfersService: TransfersService,
    private readonly zonesService: ZonesService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
    private readonly inventoryService: InventoryService,
  ) {}

  findAll(filter: FindRequisitionsFilter): Promise<Requisition[]> {
    const query: QueryFilter<RequisitionDocument> = {};
    if (filter.zoneIds) {
      query.$or = [
        { fromZoneId: { $in: filter.zoneIds } },
        { toZoneId: { $in: filter.zoneIds } },
      ];
    }
    if (filter.status) {
      query.status = filter.status;
    }
    const createdAt = buildDateRangeQuery(filter.dateFrom, filter.dateTo);
    if (createdAt) {
      query.createdAt = createdAt;
    }
    return this.requisitionModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit ?? 200)
      .lean();
  }

  async findById(id: string): Promise<Requisition> {
    const requisition = await this.requisitionModel.findById(id).lean();
    if (!requisition) {
      throw new NotFoundException('ไม่พบใบเบิกสินค้านี้');
    }
    return requisition;
  }

  async findZoneIdById(id: string, field: string): Promise<string> {
    const requisition = await this.requisitionModel
      .findById(id)
      .select(field)
      .lean();
    if (!requisition) {
      throw new NotFoundException('ไม่พบใบเบิกสินค้านี้');
    }
    const zoneId =
      field === 'fromZoneId' ? requisition.fromZoneId : requisition.toZoneId;
    return zoneId.toString();
  }

  async create(
    dto: CreateRequisitionDto,
    userId: string,
  ): Promise<Requisition> {
    if (dto.fromZoneId === dto.toZoneId) {
      throw new BadRequestException('โซนต้นทางและปลายทางต้องไม่ใช่โซนเดียวกัน');
    }
    if (!(await this.zonesService.isStockSource(dto.fromZoneId))) {
      throw new BadRequestException(
        'เบิกสินค้าได้เฉพาะจากคลังสินค้า หรือโซนที่เปิดรับสินค้า (เช่น ห้องเย็น)',
      );
    }
    const resolvedItems = await this.ingredientsService.resolveQuantities(
      dto.items.map(({ ingredientId, requestedQuantity, unitId }) => ({
        ingredientId,
        quantity: requestedQuantity,
        unitId,
      })),
    );
    const items = resolvedItems.map((resolved, index) => ({
      ingredientId: dto.items[index].ingredientId,
      requestedQuantity: resolved.baseQuantity,
      approvedQuantity: 0,
      fulfilledQuantity: 0,
      unit: resolved.baseUnit,
      unitCost: resolved.ingredient.defaultCost,
    }));

    for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt += 1) {
      const code = await this.generateCode();
      try {
        const created = await this.requisitionModel.create({
          code,
          fromZoneId: dto.fromZoneId,
          toZoneId: dto.toZoneId,
          status: 'PENDING',
          items,
          requestedBy: userId,
        });
        const requisition = created.toObject();
        await this.notificationsService.notifyByPermission({
          permissions: [PERMISSION_CODES.REQUISITION_APPROVE],
          zoneId: dto.toZoneId,
          exceptUserId: userId,
          type: 'REQUISITION_PENDING',
          title: 'มีใบเบิกรออนุมัติ',
          message: `ใบเบิก ${requisition.code} มี ${items.length} รายการ`,
          entity: 'Requisition',
          entityId: requisition._id.toString(),
        });
        return requisition;
      } catch (error) {
        if (!isDuplicateKeyError(error)) {
          throw error;
        }
      }
    }
    throw new ConflictException(
      'ไม่สามารถสร้างเลขที่ใบเบิกสินค้าได้ กรุณาลองใหม่',
    );
  }

  /**
   * What a stock-source zone holds, for anyone writing a requisition: they need to know what they
   * can ask for even though they may not open that zone's stock page.
   */
  async getSourceStock(
    zoneId: string,
  ): Promise<Array<{ ingredientId: string; quantity: number }>> {
    if (!(await this.zonesService.isStockSource(zoneId))) {
      throw new BadRequestException('โซนนี้ไม่ได้เปิดให้เบิกสินค้า');
    }
    const usable = await this.inventoryService.getUsableQuantities(zoneId);
    return [...usable].map(([ingredientId, quantity]) => ({
      ingredientId,
      quantity,
    }));
  }

  /** What the source zone can really hand over, for whoever approves the requisition. */
  async getAvailability(id: string): Promise<RequisitionAvailability[]> {
    const requisition = await this.findById(id);
    const ids = requisition.items.map((item) => item.ingredientId.toString());
    const [quantities, requesterQuantities, others] = await Promise.all([
      this.inventoryService.getUsableQuantities(
        requisition.fromZoneId.toString(),
      ),
      this.inventoryService.getQuantities(requisition.toZoneId.toString(), ids),
      this.requisitionModel
        .find({
          _id: { $ne: id },
          fromZoneId: requisition.fromZoneId,
          status: { $in: ['APPROVED', 'PARTIALLY_FULFILLED'] },
        })
        .select('items')
        .lean(),
    ]);
    const reserved = new Map<string, number>();
    for (const item of others.flatMap((other) => other.items)) {
      const key = item.ingredientId.toString();
      const waiting = Math.max(
        0,
        item.approvedQuantity - item.fulfilledQuantity,
      );
      reserved.set(key, (reserved.get(key) ?? 0) + waiting);
    }
    return ids.map((ingredientId) => ({
      ingredientId,
      available: roundQuantity(quantities.get(ingredientId) ?? 0),
      requesterQuantity: roundQuantity(
        requesterQuantities.get(ingredientId) ?? 0,
      ),
      reserved: roundQuantity(reserved.get(ingredientId) ?? 0),
    }));
  }

  async approve(
    id: string,
    dto: ApproveRequisitionDto,
    userId: string,
  ): Promise<Requisition> {
    const requisition = await this.getMutableOrThrow(id);
    if (requisition.status !== 'PENDING') {
      throw new BadRequestException('ใบเบิกสินค้านี้ไม่อยู่ในสถานะรออนุมัติ');
    }

    const overrides = new Map(
      (dto.items ?? []).map((item) => [
        item.ingredientId,
        item.approvedQuantity,
      ]),
    );
    requisition.items.forEach((item) => {
      const override = overrides.get(item.ingredientId.toString());
      item.approvedQuantity = override ?? item.requestedQuantity;
    });
    if (requisition.items.every((item) => item.approvedQuantity <= 0)) {
      throw new BadRequestException(
        'ต้องอนุมัติอย่างน้อย 1 รายการ ถ้าไม่ให้เบิกเลยให้กดปฏิเสธ',
      );
    }
    await this.assertEnoughToApprove(requisition);
    requisition.status = 'APPROVED';
    requisition.approvedBy = new Types.ObjectId(userId);
    requisition.approvedAt = new Date();
    await saveOrConflict(requisition);
    const approved = requisition.toObject();
    await this.auditLogsService.log({
      userId,
      action: 'REQUISITION_APPROVED',
      entity: 'Requisition',
      entityId: approved._id.toString(),
      after: { status: approved.status, items: approved.items },
    });
    await this.notificationsService.create({
      userId: approved.requestedBy.toString(),
      type: 'REQUISITION_APPROVED',
      title: 'ใบเบิกสินค้าได้รับการอนุมัติ',
      message: `ใบเบิก ${approved.code} ได้รับการอนุมัติแล้ว`,
      entity: 'Requisition',
      entityId: approved._id.toString(),
    });
    await this.notificationsService.notifyByPermission({
      permissions: [PERMISSION_CODES.REQUISITION_FULFILL],
      zoneId: approved.fromZoneId.toString(),
      exceptUserId: userId,
      type: 'REQUISITION_READY',
      title: 'มีใบเบิกรอจ่ายของ',
      message: `ใบเบิก ${approved.code} อนุมัติแล้ว รอจ่ายของ`,
      entity: 'Requisition',
      entityId: approved._id.toString(),
    });
    return approved;
  }

  async reject(
    id: string,
    dto: RejectRequisitionDto,
    userId: string,
  ): Promise<Requisition> {
    const requisition = await this.getMutableOrThrow(id);
    if (requisition.status !== 'PENDING') {
      throw new BadRequestException('ใบเบิกสินค้านี้ไม่อยู่ในสถานะรออนุมัติ');
    }
    requisition.status = 'REJECTED';
    requisition.rejectedBy = new Types.ObjectId(userId);
    requisition.rejectionReason = dto.rejectionReason;
    await saveOrConflict(requisition);
    const rejected = requisition.toObject();
    await this.notificationsService.create({
      userId: rejected.requestedBy.toString(),
      type: 'REQUISITION_REJECTED',
      title: 'ใบเบิกสินค้าถูกปฏิเสธ',
      message: `ใบเบิก ${rejected.code} ถูกปฏิเสธ: ${rejected.rejectionReason ?? ''}`,
      entity: 'Requisition',
      entityId: rejected._id.toString(),
    });
    return rejected;
  }

  async cancel(id: string, userId: string): Promise<Requisition> {
    const requisition = await this.getMutableOrThrow(id);
    if (!['DRAFT', 'PENDING', 'APPROVED'].includes(requisition.status)) {
      throw new BadRequestException(
        'ไม่สามารถยกเลิกใบเบิกสินค้าที่จ่ายสินค้าไปแล้วได้',
      );
    }
    requisition.status = 'CANCELLED';
    requisition.cancelledBy = new Types.ObjectId(userId);
    await saveOrConflict(requisition);
    return requisition.toObject();
  }

  async fulfill(
    id: string,
    dto: FulfillRequisitionDto,
    userId: string,
  ): Promise<Requisition> {
    const requisition = await this.getMutableOrThrow(id);
    if (!['APPROVED', 'PARTIALLY_FULFILLED'].includes(requisition.status)) {
      throw new BadRequestException(
        'ใบเบิกสินค้านี้ไม่อยู่ในสถานะที่สามารถจ่ายสินค้าได้',
      );
    }

    for (const fulfillItem of dto.items) {
      const item = requisition.items.find(
        (i) => i.ingredientId.toString() === fulfillItem.ingredientId,
      );
      if (!item) {
        throw new BadRequestException('พบวัตถุดิบที่ไม่อยู่ในใบเบิกสินค้านี้');
      }
      const remaining = item.approvedQuantity - item.fulfilledQuantity;
      if (fulfillItem.quantity > remaining) {
        throw new BadRequestException(
          `จำนวนที่จ่ายเกินจำนวนที่เหลือของรายการนี้ (เหลือ ${remaining})`,
        );
      }
    }

    await this.transfersService.executeTransfer(
      {
        fromZoneId: requisition.fromZoneId.toString(),
        toZoneId: requisition.toZoneId.toString(),
        items: dto.items,
        requisitionId: id,
        performedBy: userId,
      },
      (session) => this.recordHandover(id, dto, session),
    );
    return this.findById(id);
  }

  /** Books what was handed over, in the transaction that moves it, against the latest figures. */
  private async recordHandover(
    id: string,
    dto: FulfillRequisitionDto,
    session: ClientSession,
  ): Promise<void> {
    const requisition = await this.requisitionModel.findById(id, null, {
      session,
    });
    if (
      !requisition ||
      !['APPROVED', 'PARTIALLY_FULFILLED'].includes(requisition.status)
    ) {
      throw new ConflictException(ALREADY_HANDLED_MESSAGE);
    }
    for (const { ingredientId, quantity } of dto.items) {
      const item = requisition.items.find(
        (i) => i.ingredientId.toString() === ingredientId,
      );
      if (!item || quantity > item.approvedQuantity - item.fulfilledQuantity) {
        throw new ConflictException(ALREADY_HANDLED_MESSAGE);
      }
      item.fulfilledQuantity += quantity;
    }
    const allFulfilled = requisition.items.every(
      (item) => item.fulfilledQuantity >= item.approvedQuantity,
    );
    requisition.status = allFulfilled ? 'FULFILLED' : 'PARTIALLY_FULFILLED';
    if (allFulfilled) {
      requisition.fulfilledAt = new Date();
    }
    await saveOrConflict(requisition, session);
  }

  /**
   * Undoes a fulfilled (or partly fulfilled) requisition: moves everything that was handed
   * over back from the requester's zone to the zone it was drawn from, as a new transfer
   * linked to this requisition, and marks the requisition CANCELLED -- in one transaction.
   * Nothing is deleted, so the ledger and reports keep both the mistake and its correction.
   */
  async reverse(
    id: string,
    dto: ReverseRequisitionDto,
    userId: string,
  ): Promise<Requisition> {
    const requisition = await this.getMutableOrThrow(id);
    const status = requisition.status;
    if (status !== 'FULFILLED' && status !== 'PARTIALLY_FULFILLED') {
      throw new BadRequestException(
        'ยกเลิกและคืนของได้เฉพาะใบเบิกที่จ่ายสินค้าแล้ว (ใบที่ยังไม่จ่ายให้กดยกเลิกปกติ)',
      );
    }
    const items = requisition.items.filter(
      (item) => item.fulfilledQuantity > 0,
    );
    const ingredients = await this.ingredientsService.findManyWithUnit(
      items.map((item) => item.ingredientId.toString()),
    );
    for (const item of items) {
      const ingredient = ingredients.get(item.ingredientId.toString())!;
      // fulfilledQuantity is in the base unit of the day it was handed over.
      if (ingredient.baseUnitId.code !== item.unit) {
        throw new BadRequestException(
          `หน่วยหลักของ "${ingredient.name}" เปลี่ยนไปแล้ว (${item.unit} → ${ingredient.baseUnitId.code}) ให้โอนคืนเองที่เมนูโอนสินค้า`,
        );
      }
    }

    const reason = dto.reason.trim();
    const fromZoneId = requisition.toZoneId.toString();
    try {
      await this.transfersService.executeTransfer(
        {
          fromZoneId,
          toZoneId: requisition.fromZoneId.toString(),
          items: items.map((item) => ({
            ingredientId: item.ingredientId.toString(),
            quantity: item.fulfilledQuantity,
          })),
          requisitionId: id,
          performedBy: userId,
          remark: `ยกเลิกใบเบิก ${requisition.code}: ${reason}`,
        },
        async (session, transfer) => {
          const now = new Date();
          const updated = await this.requisitionModel.updateOne(
            {
              _id: id,
              status,
              reversedAt: null,
              // More handed over since it was read would be left behind.
              __v: requisition.__v,
            },
            {
              $set: {
                status: 'CANCELLED',
                cancelledBy: new Types.ObjectId(userId),
                reversedBy: new Types.ObjectId(userId),
                reversedAt: now,
                reversalReason: reason,
                reversalTransferId: transfer._id,
              },
              $inc: { __v: 1 },
            },
            { session },
          );
          if (updated.modifiedCount !== 1) {
            throw new ConflictException(
              'ใบเบิกนี้ถูกแก้ไขไปแล้ว กรุณาโหลดหน้าใหม่',
            );
          }
        },
      );
    } catch (error) {
      if (
        error instanceof ConflictException &&
        error.message === 'สต๊อกไม่เพียงพอ'
      ) {
        const zone = await this.zonesService.findById(fromZoneId);
        throw new ConflictException(
          `${zone.name} เหลือของไม่พอจะคืนครบตามที่จ่ายไป (อาจใช้ไปแล้วบางส่วน) ให้โอนคืนเท่าที่เหลือที่เมนูโอนสินค้าแทน`,
        );
      }
      throw error;
    }

    const reversed = await this.findById(id);
    await this.auditLogsService.log({
      userId,
      action: 'REQUISITION_REVERSED',
      entity: 'Requisition',
      entityId: id,
      before: { status },
      after: { status: 'CANCELLED', reason },
    });
    await this.notificationsService.create({
      userId: reversed.requestedBy.toString(),
      type: 'REQUISITION_REVERSED',
      title: 'ใบเบิกสินค้าถูกยกเลิกและคืนของ',
      message: `ใบเบิก ${reversed.code} ถูกยกเลิก ของถูกโอนคืนแล้ว: ${reason}`,
      entity: 'Requisition',
      entityId: id,
    });
    return reversed;
  }

  /** Approving more than the source zone holds would only fail later, when handing goods over. */
  private async assertEnoughToApprove(
    requisition: RequisitionDocument,
  ): Promise<void> {
    const quantities = await this.inventoryService.getUsableQuantities(
      requisition.fromZoneId.toString(),
    );
    for (const item of requisition.items) {
      const id = item.ingredientId.toString();
      const available = quantities.get(id) ?? 0;
      if (item.approvedQuantity > available) {
        const ingredient = await this.ingredientsService.findByIdWithUnit(id);
        throw new BadRequestException(
          `"${ingredient.name}" มีของเหลือ ${roundQuantity(available)} ${ingredient.baseUnitId.name} อนุมัติเกินนี้ไม่ได้`,
        );
      }
    }
  }

  private async getMutableOrThrow(id: string): Promise<RequisitionDocument> {
    const requisition = await this.requisitionModel.findById(id);
    if (!requisition) {
      throw new NotFoundException('ไม่พบใบเบิกสินค้านี้');
    }
    return requisition;
  }

  private async generateCode(): Promise<string> {
    const year = businessYear();
    const count = await this.requisitionModel.countDocuments({
      code: new RegExp(`^REQ-${year}-`),
    });
    return `REQ-${year}-${String(count + 1).padStart(4, '0')}`;
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}
