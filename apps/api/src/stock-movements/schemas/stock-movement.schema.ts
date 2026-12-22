import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type StockMovementDocument = HydratedDocument<StockMovement>;

export const MOVEMENT_TYPES = [
  'STOCK_IN',
  'STOCK_OUT',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'WASTE',
  'AUTO_DEDUCTION',
  'AUTO_DEDUCTION_CANCEL',
  'PRODUCTION_IN',
  'PRODUCTION_OUT',
  'UNIT_CHANGE_IN',
  'UNIT_CHANGE_OUT',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/** Movement types that add to a zone's stock (everything else in MOVEMENT_TYPES removes stock). */
export const IN_MOVEMENT_TYPES: MovementType[] = [
  'STOCK_IN',
  'TRANSFER_IN',
  'ADJUSTMENT_IN',
  'PRODUCTION_IN',
  'AUTO_DEDUCTION_CANCEL',
  'UNIT_CHANGE_IN',
];
export const OUT_MOVEMENT_TYPES: MovementType[] = [
  'STOCK_OUT',
  'TRANSFER_OUT',
  'ADJUSTMENT_OUT',
  'WASTE',
  'PRODUCTION_OUT',
  'AUTO_DEDUCTION',
  'UNIT_CHANGE_OUT',
];

export const REFERENCE_TYPES = [
  'STOCK_IN',
  'STOCK_OUT',
  'TRANSFER',
  'ADJUSTMENT',
  'STOCK_COUNT',
  'WASTE',
  'PURCHASE_ORDER',
  'MANUAL',
  'PRODUCTION',
  'IMPORT',
  'UNIT_CHANGE',
  'SALES',
] as const;
export type ReferenceType = (typeof REFERENCE_TYPES)[number];

/** Why stock left a zone on a manual Stock Out -- stored in StockMovement.reason. */
export const STOCK_OUT_REASONS = [
  'KITCHEN_USE',
  'SALE',
  'STAFF_MEAL',
  'COMPLIMENTARY',
  'OTHER',
] as const;
export type StockOutReason = (typeof STOCK_OUT_REASONS)[number];

/** The dated part of a movement: which expiry dates came in or were taken. */
@Schema({ _id: false })
export class MovementLot {
  /** 'YYYY-MM-DD' */
  @Prop({ required: true })
  expiresOn!: string;

  /** 'YYYY-MM-DD' */
  @Prop({ required: true })
  receivedOn!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Supplier', default: null })
  supplierId!: Types.ObjectId | null;

  @Prop({ required: true, min: 0 })
  quantity!: number;
}

export const MovementLotSchema = SchemaFactory.createForClass(MovementLot);

/**
 * Append-only audit trail (plan.md §23). No update/delete route is ever exposed on this
 * collection -- the only writer is StockMovementsService.record(), called internally by
 * inventory/transfers/requisitions/stock-counts.
 */
@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'stockMovements',
})
export class StockMovement {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Ingredient',
    required: true,
  })
  ingredientId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Zone',
    required: true,
  })
  zoneId!: Types.ObjectId;

  @Prop({ required: true, min: 0 })
  quantity!: number;

  @Prop({ required: true })
  unit!: string;

  @Prop({ type: String, enum: MOVEMENT_TYPES, required: true })
  movementType!: MovementType;

  @Prop({ type: String, enum: REFERENCE_TYPES, required: true })
  referenceType!: ReferenceType;

  @Prop({ type: MongooseSchema.Types.ObjectId, default: null, index: true })
  referenceId!: Types.ObjectId | null;

  @Prop({ default: 0 })
  unitCost!: number;

  @Prop({ default: 0 })
  totalCost!: number;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  performedBy!: Types.ObjectId;

  @Prop({ type: String, default: null })
  reason!: string | null;

  @Prop({ type: String, default: null })
  remark!: string | null;

  /** What the user actually keyed in (e.g. 2 ลัง) before conversion to `quantity` in the base unit. */
  @Prop({ type: Number, default: null })
  inputQuantity!: number | null;

  @Prop({ type: String, default: null })
  inputUnit!: string | null;

  /** Optional measured weight in kg, recorded alongside a count-based quantity. */
  @Prop({ type: Number, default: null, min: 0 })
  weight!: number | null;

  /** Who delivered the goods (STOCK_IN only) -- feeds the supplier billing statement. */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Supplier',
    default: null,
  })
  supplierId!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  invoiceNo!: string | null;

  /** Expiry dates behind `quantity`, for ingredients that track them; may cover only part of it. */
  @Prop({ type: [MovementLotSchema], default: undefined })
  lots?: MovementLot[];
}

export const StockMovementSchema = SchemaFactory.createForClass(StockMovement);
// Each index serves a named read; a field that already leads one needs no index of its own.
StockMovementSchema.index({ createdAt: -1 });
StockMovementSchema.index({ ingredientId: 1, createdAt: -1 });
// Stock overview: when an ingredient last moved in a zone, and the last price paid for it.
StockMovementSchema.index({ ingredientId: 1, zoneId: 1, createdAt: -1 });
StockMovementSchema.index({ ingredientId: 1, movementType: 1, createdAt: -1 });
StockMovementSchema.index({ zoneId: 1, createdAt: -1 });
StockMovementSchema.index({ movementType: 1, createdAt: -1 });
StockMovementSchema.index({ supplierId: 1, createdAt: -1 });
