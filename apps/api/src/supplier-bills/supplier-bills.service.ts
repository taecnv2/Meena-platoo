import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import {
  Connection,
  Model,
  Types,
  type ClientSession,
  type QueryFilter,
} from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuditAction } from '../audit-logs/schemas/audit-log.schema';
import {
  addDays,
  businessDate,
  firstOfMonth,
} from '../common/utils/business-date.util';
import { createWithCode } from '../common/utils/document-code.util';
import { isDuplicateKeyError } from '../common/utils/mongo-error.util';
import { round2 } from '../common/utils/number.util';
import { saveOrConflict } from '../common/utils/save-document.util';
import {
  StockMovement,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import { SuppliersService } from '../suppliers/suppliers.service';
import {
  billFigures,
  dueSoonLimit,
  shouldRemindBill,
} from './bill-figures.util';
import type {
  AddCreditNoteDto,
  CreateSupplierBillDto,
  PayBillsDto,
  UpdateSupplierBillDto,
} from './dto/supplier-bill.dto';
import {
  SupplierBill,
  type BillCreditNote,
  type BillPayment,
  type SupplierBillDocument,
} from './schemas/supplier-bill.schema';

/** OVERDUE is the part of OPEN past its due date. */
export const BILL_VIEWS = ['OPEN', 'OVERDUE', 'PAID', 'CANCELLED'] as const;
export type BillView = (typeof BILL_VIEWS)[number];

const LIST_LIMIT = 500;
/** A due date further ahead is a typing slip (wrong year). */
const MAX_CREDIT_DAYS = 365;

export interface BillTotals {
  count: number;
  amount: number;
}

export interface BillsSummary {
  today: string;
  overdue: BillTotals;
  /** Due today or within the next 7 days. */
  dueSoon: BillTotals;
  open: BillTotals;
  paidThisMonth: number;
}

export interface SupplierBillDetail {
  bill: SupplierBill;
  receipts: Array<{
    id: string;
    receivedAt: Date;
    ingredientId: string;
    quantity: number;
    unit: string;
    amount: number;
    orderId: string | null;
  }>;
}

@Injectable()
export class SupplierBillsService {
  constructor(
    @InjectModel(SupplierBill.name)
    private readonly billModel: Model<SupplierBillDocument>,
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly suppliersService: SuppliersService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  findAll(filter: {
    view?: BillView;
    supplierId?: string;
  }): Promise<SupplierBill[]> {
    const query: QueryFilter<SupplierBillDocument> = {};
    if (filter.view) {
      query.status = filter.view === 'OVERDUE' ? 'OPEN' : filter.view;
    }
    if (filter.view === 'OVERDUE') {
      query.dueOn = { $lt: businessDate() };
    }
    if (filter.supplierId) {
      query.supplierId = filter.supplierId;
    }
    const isUnpaid = filter.view === 'OPEN' || filter.view === 'OVERDUE';
    return this.billModel
      .find(query)
      .sort(isUnpaid ? { dueOn: 1, _id: 1 } : { billedOn: -1, _id: -1 })
      .limit(LIST_LIMIT)
      .lean();
  }

  async getSummary(today = businessDate()): Promise<BillsSummary> {
    const [open, paid] = await Promise.all([
      this.billModel
        .find({ status: 'OPEN' })
        .select('dueOn outstanding')
        .lean(),
      this.billModel.aggregate<{ amount: number }>([
        // Part payments count too, so open bills are read as well as paid ones.
        {
          $match: {
            status: { $in: ['OPEN', 'PAID'] },
            'payments.paidOn': { $gte: firstOfMonth(today) },
          },
        },
        { $unwind: '$payments' },
        {
          $match: {
            'payments.paidOn': { $gte: firstOfMonth(today) },
            'payments.cancelledAt': null,
          },
        },
        { $group: { _id: null, amount: { $sum: '$payments.amount' } } },
      ]),
    ]);
    return {
      today,
      overdue: total(open.filter((bill) => bill.dueOn < today)),
      dueSoon: total(
        open.filter(
          (bill) => bill.dueOn >= today && bill.dueOn <= dueSoonLimit(today),
        ),
      ),
      open: total(open),
      paidThisMonth: round2(paid[0]?.amount ?? 0),
    };
  }

  /** Open bills the morning notice should mention, the longest overdue first. */
  async getReminders(
    today: string,
  ): Promise<
    Array<{ supplierId: string; dueOn: string; outstanding: number }>
  > {
    const bills = await this.billModel
      .find({ status: 'OPEN', dueOn: { $lte: addDays(today, 1) } })
      .sort({ dueOn: 1 })
      .select('supplierId dueOn outstanding')
      .lean();
    return bills
      .filter((bill) => shouldRemindBill(bill.dueOn, today))
      .map((bill) => ({
        supplierId: bill.supplierId.toString(),
        dueOn: bill.dueOn,
        outstanding: bill.outstanding,
      }));
  }

  async findOne(id: string): Promise<SupplierBillDetail> {
    const bill = await this.billModel.findById(id).lean();
    if (!bill) {
      throw new NotFoundException('ไม่พบบิลนี้');
    }
    const receipts = await this.movementModel
      .find({ _id: { $in: [...bill.receiptIds, ...bill.releasedReceiptIds] } })
      .sort({ createdAt: 1 })
      .lean<Array<StockMovement & { _id: Types.ObjectId; createdAt: Date }>>();
    return {
      bill,
      receipts: receipts.map((row) => ({
        id: row._id.toString(),
        receivedAt: row.createdAt,
        ingredientId: row.ingredientId.toString(),
        quantity: row.inputQuantity ?? row.quantity,
        unit: row.inputUnit ?? row.unit,
        amount: round2(row.totalCost),
        orderId:
          row.referenceType === 'PURCHASE_ORDER'
            ? (row.referenceId?.toString() ?? null)
            : null,
      })),
    };
  }

  async create(
    dto: CreateSupplierBillDto,
    user: { id: string; canPay: boolean },
  ): Promise<SupplierBill> {
    if (dto.paid && !user.canPay) {
      throw new ForbiddenException('คุณไม่มีสิทธิ์บันทึกการจ่ายเงิน');
    }
    assertBillDates(dto);
    if (dto.paid) {
      assertNotFuture(dto.paid.paidOn, 'วันที่จ่าย');
    }
    await this.suppliersService.findById(dto.supplierId);
    const receiptIds = [...new Set(dto.receiptIds)];
    const [receivedAmount] = await Promise.all([
      this.getReceivedAmount(dto.supplierId, receiptIds),
      this.assertNewInvoice(dto.supplierId, dto.invoiceNo),
    ]);
    const draft = {
      ...details(dto),
      supplierId: dto.supplierId,
      receiptIds,
      receivedAmount,
      payments: dto.paid ? [payment(dto.paid, dto.amount, user.id)] : [],
      creditNotes: [],
    };
    const created = await createWithCode({
      prefix: 'BL',
      count: (code) => this.billModel.countDocuments({ code }),
      create: async (code) => {
        try {
          return await this.billModel.create({
            ...draft,
            ...billFigures(draft),
            code,
            status: dto.paid ? 'PAID' : 'OPEN',
            createdBy: user.id,
          });
        } catch (error) {
          if (isReceiptTaken(error)) {
            throw new ConflictException(
              'ของบางรายการอยู่ในบิลอื่นแล้ว กรุณาโหลดหน้าใหม่',
            );
          }
          throw error;
        }
      },
      conflictMessage: 'ไม่สามารถสร้างเลขที่บิลได้ กรุณาลองใหม่',
    });
    const bill = created.toObject();
    await this.audit('SUPPLIER_BILL_CREATED', bill, user.id, {
      after: summary(bill),
    });
    return bill;
  }

  async update(
    id: string,
    dto: UpdateSupplierBillDto,
    userId: string,
  ): Promise<SupplierBill> {
    assertBillDates(dto);
    const bill = await this.getOpen(id);
    await this.assertNewInvoice(bill.supplierId.toString(), dto.invoiceNo, id);
    const before = summary(bill);
    bill.set(details(dto));
    if (bill.creditAmount + bill.paidAmount > bill.amount) {
      throw new BadRequestException(
        'ยอดบิลต้องไม่น้อยกว่าที่จ่ายและลดหนี้ไปแล้ว',
      );
    }
    settle(bill);
    await saveOrConflict(bill);
    await this.audit('SUPPLIER_BILL_UPDATED', bill, userId, {
      before,
      after: summary(bill),
    });
    return bill.toObject();
  }

  /** Frees its receipts for another bill. A bill that was paid must have the payment undone first. */
  async cancel(
    id: string,
    reason: string,
    userId: string,
  ): Promise<SupplierBill> {
    const bill = await this.getActive(id);
    if (bill.paidAmount > 0) {
      throw new BadRequestException(
        'บิลนี้มีการจ่ายแล้ว ให้ยกเลิกรายการจ่ายก่อน',
      );
    }
    bill.status = 'CANCELLED';
    bill.releasedReceiptIds = bill.receiptIds;
    bill.receiptIds = [];
    bill.cancelledBy = new Types.ObjectId(userId);
    bill.cancelReason = reason.trim();
    await saveOrConflict(bill);
    await this.audit('SUPPLIER_BILL_CANCELLED', bill, userId, {
      remark: reason.trim(),
    });
    return bill.toObject();
  }

  /** All bills or none: one transfer to a supplier often settles several. */
  async pay(dto: PayBillsDto, userId: string): Promise<SupplierBill[]> {
    assertNotFuture(dto.paidOn, 'วันที่จ่าย');
    const ids = dto.bills.map((row) => row.billId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('มีบิลซ้ำกันในรายการจ่าย');
    }
    const paid = await this.inTransaction(async (session) => {
      const saved: SupplierBill[] = [];
      for (const { billId, amount } of dto.bills) {
        const bill = await this.getOpen(billId, session);
        if (saved.length > 0 && !saved[0].supplierId.equals(bill.supplierId)) {
          throw new BadRequestException(
            'จ่ายพร้อมกันได้เฉพาะบิลของ Supplier เดียวกัน',
          );
        }
        if (amount > bill.outstanding) {
          throw new ConflictException(
            `บิล ${bill.code} ค้างจ่าย ${bill.outstanding} บาท จ่ายเกินนี้ไม่ได้`,
          );
        }
        bill.payments.push(payment(dto, amount, userId) as BillPayment);
        settle(bill);
        await saveOrConflict(bill, session);
        saved.push(bill.toObject());
      }
      return saved;
    });
    for (const [index, bill] of paid.entries()) {
      await this.audit('SUPPLIER_BILL_PAID', bill, userId, {
        after: {
          code: bill.code,
          amount: dto.bills[index].amount,
          paidOn: dto.paidOn,
          outstanding: bill.outstanding,
        },
      });
    }
    return paid;
  }

  async cancelPayment(
    id: string,
    paymentId: string,
    reason: string,
    userId: string,
  ): Promise<SupplierBill> {
    const bill = await this.getActive(id);
    const amount = cancelEntry(bill.payments, paymentId, reason, userId);
    settle(bill);
    await saveOrConflict(bill);
    await this.audit('SUPPLIER_BILL_PAYMENT_CANCELLED', bill, userId, {
      before: { code: bill.code, amount },
      remark: reason.trim(),
    });
    return bill.toObject();
  }

  async addCreditNote(
    id: string,
    dto: AddCreditNoteDto,
    userId: string,
  ): Promise<SupplierBill> {
    assertNotFuture(dto.issuedOn, 'วันที่ลดหนี้');
    const bill = await this.getOpen(id);
    if (dto.amount > bill.outstanding) {
      throw new BadRequestException(
        `บิลนี้ค้างจ่าย ${bill.outstanding} บาท ลดหนี้เกินนี้ไม่ได้ ส่วนที่เหลือให้ใส่ในบิลถัดไป`,
      );
    }
    bill.creditNotes.push({
      issuedOn: dto.issuedOn,
      amount: dto.amount,
      creditNoteNo: dto.creditNoteNo?.trim() || null,
      reason: dto.reason.trim(),
      recordedBy: new Types.ObjectId(userId),
      recordedAt: new Date(),
    } as BillCreditNote);
    settle(bill);
    await saveOrConflict(bill);
    await this.audit('SUPPLIER_BILL_CREDITED', bill, userId, {
      after: {
        code: bill.code,
        amount: dto.amount,
        outstanding: bill.outstanding,
      },
      remark: dto.reason.trim(),
    });
    return bill.toObject();
  }

  async cancelCreditNote(
    id: string,
    creditNoteId: string,
    reason: string,
    userId: string,
  ): Promise<SupplierBill> {
    const bill = await this.getActive(id);
    const amount = cancelEntry(bill.creditNotes, creditNoteId, reason, userId);
    settle(bill);
    await saveOrConflict(bill);
    await this.audit('SUPPLIER_BILL_CREDIT_CANCELLED', bill, userId, {
      before: { code: bill.code, amount },
      remark: reason.trim(),
    });
    return bill.toObject();
  }

  private async getActive(
    id: string,
    session?: ClientSession,
  ): Promise<SupplierBillDocument> {
    const bill = await this.billModel.findById(id, null, { session });
    if (!bill) {
      throw new NotFoundException('ไม่พบบิลนี้');
    }
    if (bill.status === 'CANCELLED') {
      throw new BadRequestException('บิลนี้ถูกยกเลิกไปแล้ว');
    }
    return bill;
  }

  private async getOpen(
    id: string,
    session?: ClientSession,
  ): Promise<SupplierBillDocument> {
    const bill = await this.getActive(id, session);
    if (bill.status === 'PAID') {
      throw new BadRequestException(`บิล ${bill.code} จ่ายครบแล้ว`);
    }
    return bill;
  }

  private async getReceivedAmount(
    supplierId: string,
    receiptIds: string[],
  ): Promise<number> {
    if (receiptIds.length === 0) {
      return 0;
    }
    const rows = await this.movementModel
      .find({ _id: { $in: receiptIds }, supplierId, movementType: 'STOCK_IN' })
      .select('totalCost')
      .lean();
    if (rows.length !== receiptIds.length) {
      throw new BadRequestException(
        'พบของที่ไม่ได้รับจาก Supplier นี้ กรุณาโหลดหน้าใหม่',
      );
    }
    return round2(rows.reduce((sum, row) => sum + row.totalCost, 0));
  }

  /** The same paper entered twice is how a bill gets paid twice. */
  private async assertNewInvoice(
    supplierId: string,
    invoiceNo: string | undefined,
    exceptId?: string,
  ): Promise<void> {
    const wanted = invoiceNo?.trim();
    if (!wanted) {
      return;
    }
    const existing = await this.billModel
      .findOne({
        supplierId,
        invoiceNo: wanted,
        status: { $ne: 'CANCELLED' },
        ...(exceptId && { _id: { $ne: exceptId } }),
      })
      .select('code')
      .lean();
    if (existing) {
      throw new ConflictException(
        `บันทึกบิลเลขที่ ${wanted} ของ Supplier นี้ไว้แล้ว (${existing.code})`,
      );
    }
  }

  private async inTransaction<T>(
    fn: (session: ClientSession) => Promise<T>,
  ): Promise<T> {
    const session = await this.connection.startSession();
    try {
      return await session.withTransaction(() => fn(session));
    } finally {
      await session.endSession();
    }
  }

  private audit(
    action: AuditAction,
    bill: { _id?: Types.ObjectId; code: string },
    userId: string,
    details: {
      before?: Record<string, unknown>;
      after?: Record<string, unknown>;
      remark?: string;
    },
  ) {
    return this.auditLogsService.log({
      userId,
      action,
      entity: 'SupplierBill',
      entityId: String(bill._id),
      ...details,
    });
  }
}

/** The editable part of a bill. */
function details(dto: UpdateSupplierBillDto) {
  return {
    invoiceNo: dto.invoiceNo?.trim() || null,
    billedOn: dto.billedOn,
    dueOn: dto.dueOn,
    amount: dto.amount,
    remark: dto.remark?.trim() || null,
  };
}

function summary(bill: SupplierBill) {
  return {
    code: bill.code,
    invoiceNo: bill.invoiceNo,
    billedOn: bill.billedOn,
    dueOn: bill.dueOn,
    amount: bill.amount,
    remark: bill.remark,
  };
}

function payment(
  dto: { paidOn: string; method: BillPayment['method']; reference?: string },
  amount: number,
  userId: string,
): Omit<BillPayment, '_id'> {
  return {
    paidOn: dto.paidOn,
    amount,
    method: dto.method,
    reference: dto.reference?.trim() || null,
    recordedBy: new Types.ObjectId(userId),
    recordedAt: new Date(),
    cancelledAt: null,
    cancelledBy: null,
    cancelReason: null,
  };
}

function settle(bill: SupplierBill): void {
  Object.assign(bill, billFigures(bill));
  bill.status = bill.outstanding <= 0 ? 'PAID' : 'OPEN';
}

/** Kept with who undid it and why; returns the amount. */
function cancelEntry(
  entries: Array<BillPayment | BillCreditNote>,
  id: string,
  reason: string,
  userId: string,
): number {
  const entry = entries.find((row) => row._id.toString() === id);
  if (!entry) {
    throw new NotFoundException('ไม่พบรายการนี้ในบิล');
  }
  if (entry.cancelledAt) {
    throw new BadRequestException('รายการนี้ถูกยกเลิกไปแล้ว');
  }
  entry.cancelledAt = new Date();
  entry.cancelledBy = new Types.ObjectId(userId);
  entry.cancelReason = reason.trim();
  return entry.amount;
}

function assertBillDates(dto: { billedOn: string; dueOn: string }): void {
  assertNotFuture(dto.billedOn, 'วันที่ในบิล');
  if (dto.dueOn < dto.billedOn) {
    throw new BadRequestException('วันครบกำหนดต้องไม่ก่อนวันที่ในบิล');
  }
  if (dto.dueOn > addDays(dto.billedOn, MAX_CREDIT_DAYS)) {
    throw new BadRequestException('วันครบกำหนดต้องไม่เกิน 1 ปีจากวันที่ในบิล');
  }
}

function assertNotFuture(date: string, label: string): void {
  if (date > businessDate()) {
    throw new BadRequestException(`${label}ต้องไม่เกินวันนี้`);
  }
}

function isReceiptTaken(error: unknown): boolean {
  return (
    isDuplicateKeyError(error) &&
    'receiptIds' in ((error as { keyPattern?: object }).keyPattern ?? {})
  );
}

function total(bills: Array<{ outstanding: number }>): BillTotals {
  return {
    count: bills.length,
    amount: round2(bills.reduce((sum, bill) => sum + bill.outstanding, 0)),
  };
}
