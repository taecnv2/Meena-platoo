import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { QueryFilter, Model, Types } from 'mongoose';
import { buildDateRangeQuery } from '../common/utils/date-range.util';
import {
  addDays,
  businessDate,
  firstOfMonth,
  startOfBusinessDate,
  businessYear,
} from '../common/utils/business-date.util';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import {
  assertNotExpired,
  InventoryService,
} from '../inventory/inventory.service';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { NotificationsService } from '../notifications/notifications.service';
import { ZonesService } from '../zones/zones.service';
import {
  ALREADY_HANDLED_MESSAGE,
  saveOrConflict,
} from '../common/utils/save-document.util';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { ReceivePurchaseOrderDto } from './dto/receive-purchase-order.dto';
import { RejectPurchaseOrderDto } from './dto/reject-purchase-order.dto';
import { ReschedulePurchaseOrderDto } from './dto/reschedule-purchase-order.dto';
import { orderProgress } from './order-progress.util';
import {
  PurchaseOrder,
  PurchaseOrderDocument,
  PurchaseOrderStatus,
} from './schemas/purchase-order.schema';

/** WAITING: approved, not everything delivered. OVERDUE: the same, past the delivery date. */
export const PURCHASE_ORDER_VIEWS = ['WAITING', 'OVERDUE'] as const;
export type PurchaseOrderView = (typeof PURCHASE_ORDER_VIEWS)[number];

const WAITING_STATUSES: PurchaseOrderStatus[] = [
  'APPROVED',
  'PARTIALLY_RECEIVED',
];

export interface PurchaseOrderTotals {
  count: number;
  value: number;
}

export interface PurchasingSummary {
  today: string;
  /** Submitted this month and not refused or cancelled. */
  orderedThisMonth: PurchaseOrderTotals;
  /** `value` is only the part that has not come yet. */
  incoming: PurchaseOrderTotals;
  overdue: PurchaseOrderTotals;
  pending: PurchaseOrderTotals;
}

export interface FindPurchaseOrdersFilter {
  status?: PurchaseOrderStatus;
  view?: PurchaseOrderView;
  supplierId?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

const MAX_CODE_RETRIES = 5;

@Injectable()
export class PurchasingService {
  constructor(
    @InjectModel(PurchaseOrder.name)
    private readonly purchaseOrderModel: Model<PurchaseOrderDocument>,
    private readonly ingredientsService: IngredientsService,
    private readonly inventoryService: InventoryService,
    private readonly zonesService: ZonesService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  findAll(filter: FindPurchaseOrdersFilter): Promise<PurchaseOrder[]> {
    const query: QueryFilter<PurchaseOrderDocument> = {};
    if (filter.status) {
      query.status = filter.status;
    }
    if (filter.view) {
      query.status = { $in: WAITING_STATUSES };
    }
    if (filter.view === 'OVERDUE') {
      query.expectedOn = { $ne: null, $lt: businessDate() };
    }
    if (filter.supplierId) {
      query.supplierId = filter.supplierId;
    }
    const createdAt = buildDateRangeQuery(filter.dateFrom, filter.dateTo);
    if (createdAt) {
      query.createdAt = createdAt;
    }
    return this.purchaseOrderModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit ?? 200)
      .lean();
  }

  /** The figures above the order list; not affected by its filters. */
  async getSummary(): Promise<PurchasingSummary> {
    const today = businessDate();
    const since = startOfBusinessDate(firstOfMonth(today));
    const [thisMonth, open] = await Promise.all([
      this.purchaseOrderModel
        .find({
          createdAt: { $gte: since },
          status: { $nin: ['DRAFT', 'REJECTED', 'CANCELLED'] },
        })
        .select('items')
        .lean(),
      this.purchaseOrderModel
        .find({ status: { $in: ['PENDING', ...WAITING_STATUSES] } })
        .select('items status expectedOn')
        .lean(),
    ]);
    const waiting = open.filter((order) => order.status !== 'PENDING');
    return {
      today,
      orderedThisMonth: total(thisMonth, 'orderedValue'),
      incoming: total(waiting, 'outstandingValue'),
      overdue: total(
        waiting.filter((order) => order.expectedOn && order.expectedOn < today),
        'outstandingValue',
      ),
      pending: total(
        open.filter((order) => order.status === 'PENDING'),
        'orderedValue',
      ),
    };
  }

  async findById(id: string): Promise<PurchaseOrder> {
    const purchaseOrder = await this.purchaseOrderModel.findById(id).lean();
    if (!purchaseOrder) {
      throw new NotFoundException('ไม่พบใบสั่งซื้อนี้');
    }
    return purchaseOrder;
  }

  async create(
    dto: CreatePurchaseOrderDto,
    userId: string,
  ): Promise<PurchaseOrder> {
    if (dto.expectedOn) {
      assertDeliverable(dto.expectedOn);
    }
    const warehouseZoneId = await this.zonesService.getWarehouseZoneId();
    const items = await Promise.all(
      dto.items.map(async (item) => {
        const resolved = await this.ingredientsService.resolveQuantity(
          item.ingredientId,
          item.orderedQuantity,
          item.unitId,
        );
        return {
          ingredientId: item.ingredientId,
          orderedQuantity: item.orderedQuantity,
          receivedQuantity: 0,
          unit: resolved.inputUnit,
          unitId: item.unitId ?? resolved.ingredient.baseUnitId._id,
          conversionFactor: resolved.factor,
          unitCost: item.unitCost,
        };
      }),
    );

    for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt += 1) {
      const code = await this.generateCode();
      try {
        const created = await this.purchaseOrderModel.create({
          code,
          supplierId: dto.supplierId,
          status: 'DRAFT',
          items,
          deliveryZoneId: warehouseZoneId,
          createdBy: userId,
          expectedOn: dto.expectedOn ?? null,
          remark: dto.remark ?? null,
        });
        return created.toObject();
      } catch (error) {
        if (!isDuplicateKeyError(error)) {
          throw error;
        }
      }
    }
    throw new ConflictException(
      'ไม่สามารถสร้างเลขที่ใบสั่งซื้อได้ กรุณาลองใหม่',
    );
  }

  async submit(id: string, userId: string): Promise<PurchaseOrder> {
    const purchaseOrder = await this.getMutableOrThrow(id);
    if (purchaseOrder.status !== 'DRAFT') {
      throw new BadRequestException('ใบสั่งซื้อนี้ไม่อยู่ในสถานะร่าง');
    }
    purchaseOrder.status = 'PENDING';
    await saveOrConflict(purchaseOrder);
    const submitted = purchaseOrder.toObject();
    await this.notificationsService.notifyByPermission({
      permissions: [PERMISSION_CODES.PURCHASING_APPROVE],
      exceptUserId: userId,
      type: 'PURCHASE_PENDING',
      title: 'มีใบสั่งซื้อรออนุมัติ',
      message: `ใบสั่งซื้อ ${submitted.code} มี ${submitted.items.length} รายการ`,
      entity: 'PurchaseOrder',
      entityId: submitted._id.toString(),
    });
    return submitted;
  }

  async approve(id: string, userId: string): Promise<PurchaseOrder> {
    const purchaseOrder = await this.getMutableOrThrow(id);
    if (purchaseOrder.status !== 'PENDING') {
      throw new BadRequestException('ใบสั่งซื้อนี้ไม่อยู่ในสถานะรออนุมัติ');
    }
    purchaseOrder.status = 'APPROVED';
    purchaseOrder.approvedBy = new Types.ObjectId(userId);
    purchaseOrder.approvedAt = new Date();
    await saveOrConflict(purchaseOrder);
    const approved = purchaseOrder.toObject();
    await this.notificationsService.create({
      userId: approved.createdBy.toString(),
      type: 'PURCHASE_APPROVED',
      title: 'ใบสั่งซื้อได้รับการอนุมัติ',
      message: `ใบสั่งซื้อ ${approved.code} ได้รับการอนุมัติแล้ว`,
      entity: 'PurchaseOrder',
      entityId: approved._id.toString(),
    });
    return approved;
  }

  async reject(
    id: string,
    dto: RejectPurchaseOrderDto,
    userId: string,
  ): Promise<PurchaseOrder> {
    const purchaseOrder = await this.getMutableOrThrow(id);
    if (purchaseOrder.status !== 'PENDING') {
      throw new BadRequestException('ใบสั่งซื้อนี้ไม่อยู่ในสถานะรออนุมัติ');
    }
    purchaseOrder.status = 'REJECTED';
    purchaseOrder.rejectedBy = new Types.ObjectId(userId);
    purchaseOrder.rejectionReason = dto.rejectionReason;
    await saveOrConflict(purchaseOrder);
    const rejected = purchaseOrder.toObject();
    await this.notificationsService.create({
      userId: rejected.createdBy.toString(),
      type: 'PURCHASE_REJECTED',
      title: 'ใบสั่งซื้อถูกปฏิเสธ',
      message: `ใบสั่งซื้อ ${rejected.code} ถูกปฏิเสธ: ${rejected.rejectionReason ?? ''}`,
      entity: 'PurchaseOrder',
      entityId: rejected._id.toString(),
    });
    return rejected;
  }

  /** The supplier asked for another day (or an old order never had one). */
  async reschedule(
    id: string,
    dto: ReschedulePurchaseOrderDto,
    userId: string,
  ): Promise<PurchaseOrder> {
    const purchaseOrder = await this.getMutableOrThrow(id);
    if (['RECEIVED', 'REJECTED', 'CANCELLED'].includes(purchaseOrder.status)) {
      throw new BadRequestException(
        'ใบสั่งซื้อนี้จบแล้ว จึงเปลี่ยนวันนัดส่งไม่ได้',
      );
    }
    assertDeliverable(dto.expectedOn);
    const before = purchaseOrder.expectedOn ?? null;
    if (before === dto.expectedOn) {
      return purchaseOrder.toObject();
    }
    purchaseOrder.expectedOn = dto.expectedOn;
    if (before) {
      purchaseOrder.rescheduleCount = (purchaseOrder.rescheduleCount ?? 0) + 1;
    }
    await saveOrConflict(purchaseOrder);
    await this.auditLogsService.log({
      userId,
      action: 'PURCHASE_RESCHEDULED',
      entity: 'PurchaseOrder',
      entityId: id,
      before: { code: purchaseOrder.code, expectedOn: before },
      after: { code: purchaseOrder.code, expectedOn: dto.expectedOn },
      remark: dto.reason?.trim() || null,
    });
    return purchaseOrder.toObject();
  }

  async cancel(id: string, userId: string): Promise<PurchaseOrder> {
    const purchaseOrder = await this.getMutableOrThrow(id);
    if (!['DRAFT', 'PENDING'].includes(purchaseOrder.status)) {
      throw new BadRequestException(
        'ไม่สามารถยกเลิกใบสั่งซื้อที่อนุมัติแล้วได้',
      );
    }
    purchaseOrder.status = 'CANCELLED';
    purchaseOrder.cancelledBy = new Types.ObjectId(userId);
    await saveOrConflict(purchaseOrder);
    return purchaseOrder.toObject();
  }

  /**
   * The stock and the order's receivedQuantity/status change in one transaction. The callback
   * reads the order again with the session, so a retry never applies the same delivery twice.
   */
  async receive(
    id: string,
    dto: ReceivePurchaseOrderDto,
    userId: string,
    zoneAccess?: { isSuperScope: boolean; zoneIds: string[] },
  ): Promise<PurchaseOrder> {
    const purchaseOrder = await this.getMutableOrThrow(id);
    if (!['APPROVED', 'PARTIALLY_RECEIVED'].includes(purchaseOrder.status)) {
      throw new BadRequestException(
        'ใบสั่งซื้อนี้ไม่อยู่ในสถานะที่สามารถรับสินค้าได้',
      );
    }

    const receivedItems: Array<{
      ingredientId: string;
      quantity: number;
      unit: string;
      unitCost: number;
      conversionFactor: number;
      expiresOn: string | null;
    }> = [];
    assertNotExpired(dto.items);
    for (const receiveItem of dto.items) {
      const item = purchaseOrder.items.find(
        (i) => i.ingredientId.toString() === receiveItem.ingredientId,
      );
      if (!item) {
        throw new BadRequestException('พบวัตถุดิบที่ไม่อยู่ในใบสั่งซื้อนี้');
      }
      const remaining = roundQuantity(
        item.orderedQuantity - item.receivedQuantity,
      );
      const quantity = receiveItem.quantity ?? remaining;
      if (quantity <= 0 || quantity > remaining) {
        throw new BadRequestException(
          `จำนวนที่รับต้องมากกว่า 0 และไม่เกินจำนวนที่เหลือของรายการนี้ (เหลือ ${remaining})`,
        );
      }
      receivedItems.push({
        ingredientId: item.ingredientId.toString(),
        quantity,
        unit: item.unit,
        unitCost: receiveItem.unitCost ?? item.unitCost,
        conversionFactor: item.conversionFactor ?? 1,
        expiresOn: receiveItem.expiresOn ?? null,
      });
    }

    const zoneId = dto.zoneId ?? purchaseOrder.deliveryZoneId.toString();
    // @ZoneScope only checks a zoneId present in the body; the default delivery zone is checked here.
    if (
      zoneAccess &&
      !zoneAccess.isSuperScope &&
      !zoneAccess.zoneIds.includes(zoneId)
    ) {
      throw new ForbiddenException('คุณไม่มีสิทธิ์เข้าถึงโซนนี้');
    }
    await this.zonesService.assertCanReceive(zoneId);
    const baseUnits = new Map<string, string>();
    for (const item of receivedItems) {
      const ingredient = await this.ingredientsService.findByIdWithUnit(
        item.ingredientId,
      );
      baseUnits.set(item.ingredientId, ingredient.baseUnitId.code);
    }
    const supplierId = purchaseOrder.supplierId.toString();
    const invoiceNo = dto.invoiceNo?.trim() || null;
    const received = await this.inventoryService.withTransaction(
      async (session) => {
        const order = await this.purchaseOrderModel.findById(id, null, {
          session,
        });
        if (
          !order ||
          !['APPROVED', 'PARTIALLY_RECEIVED'].includes(order.status)
        ) {
          throw new ConflictException(ALREADY_HANDLED_MESSAGE);
        }
        for (const item of receivedItems) {
          await this.inventoryService.receive(
            {
              ingredientId: item.ingredientId,
              zoneId,
              quantity: roundQuantity(item.quantity * item.conversionFactor),
              unit: baseUnits.get(item.ingredientId) ?? item.unit,
              movementType: 'STOCK_IN',
              referenceType: 'PURCHASE_ORDER',
              referenceId: id,
              unitCost: item.unitCost / item.conversionFactor,
              performedBy: userId,
              inputQuantity: item.quantity,
              inputUnit: item.unit,
              supplierId,
              invoiceNo,
              expiresOn: item.expiresOn,
            },
            session,
          );
        }
        recordDelivery(
          order,
          receivedItems,
          Boolean(dto.closeShortage),
          userId,
        );
        await saveOrConflict(order, session);
        return order.toObject();
      },
    );

    await this.auditLogsService.log({
      userId,
      action: 'PURCHASE_RECEIVED',
      entity: 'PurchaseOrder',
      entityId: id,
      after: { status: received.status, zoneId, invoiceNo, receivedItems },
    });
    return received;
  }

  /** The supplier won't send the rest: finish a partly received order without moving stock. */
  async closeShortage(id: string, userId: string): Promise<PurchaseOrder> {
    const purchaseOrder = await this.getMutableOrThrow(id);
    if (purchaseOrder.status !== 'PARTIALLY_RECEIVED') {
      throw new BadRequestException(
        'ปิดยอดส่วนที่ขาดได้เฉพาะใบสั่งซื้อที่รับสินค้าบางส่วนแล้ว',
      );
    }
    const now = new Date();
    purchaseOrder.status = 'RECEIVED';
    purchaseOrder.completedAt = now;
    purchaseOrder.shortageClosedAt = now;
    purchaseOrder.shortageClosedBy = new Types.ObjectId(userId);
    await saveOrConflict(purchaseOrder);
    await this.auditLogsService.log({
      userId,
      action: 'PURCHASE_SHORTAGE_CLOSED',
      entity: 'PurchaseOrder',
      entityId: id,
      before: { status: 'PARTIALLY_RECEIVED' },
      after: { status: 'RECEIVED' },
    });
    return purchaseOrder.toObject();
  }

  private async getMutableOrThrow(id: string): Promise<PurchaseOrderDocument> {
    const purchaseOrder = await this.purchaseOrderModel.findById(id);
    if (!purchaseOrder) {
      throw new NotFoundException('ไม่พบใบสั่งซื้อนี้');
    }
    return purchaseOrder;
  }

  private async generateCode(): Promise<string> {
    const year = businessYear();
    const count = await this.purchaseOrderModel.countDocuments({
      code: new RegExp(`^PO-${year}-`),
    });
    return `PO-${year}-${String(count + 1).padStart(4, '0')}`;
  }
}

/** Adds a delivery to the order's received figures and moves its status on. */
function recordDelivery(
  order: PurchaseOrder,
  delivered: Array<{ ingredientId: string; quantity: number }>,
  closeShortage: boolean,
  userId: string,
): void {
  for (const { ingredientId, quantity } of delivered) {
    const item = order.items.find(
      (i) => i.ingredientId.toString() === ingredientId,
    );
    const total = roundQuantity((item?.receivedQuantity ?? 0) + quantity);
    if (!item || total > item.orderedQuantity) {
      throw new ConflictException(ALREADY_HANDLED_MESSAGE);
    }
    item.receivedQuantity = total;
  }
  const now = new Date();
  const allReceived = order.items.every(
    (item) => item.receivedQuantity >= item.orderedQuantity,
  );
  const isDone = allReceived || closeShortage;
  order.lastReceivedAt = now;
  order.status = isDone ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
  if (isDone) {
    order.completedAt = now;
  }
  if (isDone && !allReceived) {
    order.shortageClosedAt = now;
    order.shortageClosedBy = new Types.ObjectId(userId);
  }
}

/** A date far ahead is a typing slip (wrong year), not a delivery. */
const MAX_DELIVERY_DAYS = 365;

function assertDeliverable(expectedOn: string): void {
  const today = businessDate();
  if (expectedOn < today) {
    throw new BadRequestException('วันนัดส่งต้องเป็นวันนี้หรือหลังจากนี้');
  }
  if (expectedOn > addDays(today, MAX_DELIVERY_DAYS)) {
    throw new BadRequestException('วันนัดส่งต้องไม่เกิน 1 ปีจากวันนี้');
  }
}

function total(
  orders: Array<Pick<PurchaseOrder, 'items'>>,
  field: 'orderedValue' | 'outstandingValue',
): PurchaseOrderTotals {
  const value = orders.reduce(
    (sum, order) => sum + orderProgress(order.items)[field],
    0,
  );
  return { count: orders.length, value: Math.round(value * 100) / 100 };
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}
