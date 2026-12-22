import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type SupplierBillDocument = HydratedDocument<SupplierBill>;

export const BILL_STATUSES = ['OPEN', 'PAID', 'CANCELLED'] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];

export const PAYMENT_METHODS = ['TRANSFER', 'CASH', 'CHEQUE', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Written down after the money was paid elsewhere; this system never moves money. */
@Schema()
export class BillPayment {
  _id!: Types.ObjectId;

  /** 'YYYY-MM-DD' */
  @Prop({ required: true })
  paidOn!: string;

  @Prop({ required: true, min: 0 })
  amount!: number;

  @Prop({ type: String, enum: PAYMENT_METHODS, required: true })
  method!: PaymentMethod;

  /** Transfer or cheque number. */
  @Prop({ type: String, default: null })
  reference!: string | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  recordedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  recordedAt!: Date;

  @Prop({ type: Date, default: null })
  cancelledAt!: Date | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  cancelledBy!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  cancelReason!: string | null;
}

export const BillPaymentSchema = SchemaFactory.createForClass(BillPayment);

/** ใบลดหนี้: lowers what is owed. Goods sent back leave the stock through their own record. */
@Schema()
export class BillCreditNote {
  _id!: Types.ObjectId;

  /** 'YYYY-MM-DD' */
  @Prop({ required: true })
  issuedOn!: string;

  @Prop({ required: true, min: 0 })
  amount!: number;

  /** The supplier's own number. */
  @Prop({ type: String, default: null })
  creditNoteNo!: string | null;

  @Prop({ required: true })
  reason!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  recordedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  recordedAt!: Date;

  @Prop({ type: Date, default: null })
  cancelledAt!: Date | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  cancelledBy!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  cancelReason!: string | null;
}

export const BillCreditNoteSchema =
  SchemaFactory.createForClass(BillCreditNote);

/** What a supplier charged, when it is due and what was paid. Moves no stock. */
@Schema({
  timestamps: true,
  collection: 'supplierBills',
  // Two people recording a payment at once: the second save is refused.
  optimisticConcurrency: true,
})
export class SupplierBill {
  @Prop({ required: true, unique: true })
  code!: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Supplier',
    required: true,
  })
  supplierId!: Types.ObjectId;

  /** The number printed on the supplier's bill. */
  @Prop({ type: String, default: null })
  invoiceNo!: string | null;

  /** 'YYYY-MM-DD' */
  @Prop({ required: true })
  billedOn!: string;

  /** 'YYYY-MM-DD' */
  @Prop({ required: true })
  dueOn!: string;

  /** The total on the bill, which may differ from the goods (VAT, delivery, a wrong price). */
  @Prop({ required: true, min: 0 })
  amount!: number;

  /** STOCK_IN movements this bill charges for. A receipt is on one bill at most (unique index). */
  @Prop({ type: [MongooseSchema.Types.ObjectId], default: [] })
  receiptIds!: Types.ObjectId[];

  /** Set on cancelling, which frees the receipts for another bill. */
  @Prop({ type: [MongooseSchema.Types.ObjectId], default: [] })
  releasedReceiptIds!: Types.ObjectId[];

  /** Value of those receipts when the bill was recorded. */
  @Prop({ default: 0, min: 0 })
  receivedAmount!: number;

  @Prop({ type: [BillPaymentSchema], default: [] })
  payments!: BillPayment[];

  @Prop({ type: [BillCreditNoteSchema], default: [] })
  creditNotes!: BillCreditNote[];

  /** These three are always written together from billFigures(). */
  @Prop({ default: 0 })
  paidAmount!: number;

  @Prop({ default: 0 })
  creditAmount!: number;

  @Prop({ required: true })
  outstanding!: number;

  @Prop({ type: String, enum: BILL_STATUSES, default: 'OPEN' })
  status!: BillStatus;

  @Prop({ type: String, default: null })
  remark!: string | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  cancelledBy!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  cancelReason!: string | null;
}

export const SupplierBillSchema = SchemaFactory.createForClass(SupplierBill);
SupplierBillSchema.index({ status: 1, dueOn: 1 });
SupplierBillSchema.index({ supplierId: 1, billedOn: -1 });
SupplierBillSchema.index(
  { receiptIds: 1 },
  {
    unique: true,
    // Bills without receipts would otherwise all collide on "empty".
    partialFilterExpression: { 'receiptIds.0': { $exists: true } },
  },
);
