import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type IngredientDocument = HydratedDocument<Ingredient>;

/** An extra unit this ingredient can be counted in: 1 `unitId` = `factor` x base unit (1 ลัง = 12 ขวด). */
@Schema({ _id: false })
export class IngredientUnitConversion {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Unit', required: true })
  unitId!: Types.ObjectId;

  @Prop({ required: true, min: 0 })
  factor!: number;
}

export const IngredientUnitConversionSchema = SchemaFactory.createForClass(
  IngredientUnitConversion,
);

/** What one zone should keep at least, base unit; a zone without a row has no minimum of its own. */
@Schema({ _id: false })
export class ZoneMinimum {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Zone', required: true })
  zoneId!: Types.ObjectId;

  @Prop({ required: true, min: 0 })
  quantity!: number;
}

export const ZoneMinimumSchema = SchemaFactory.createForClass(ZoneMinimum);

@Schema({ timestamps: true, collection: 'ingredients' })
export class Ingredient {
  @Prop({
    required: true,
    unique: true,
    index: true,
    uppercase: true,
    trim: true,
  })
  code!: string;

  @Prop({ required: true, index: true, trim: true })
  name!: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Category',
    required: true,
    index: true,
  })
  categoryId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Unit', required: true })
  baseUnitId!: Types.ObjectId;

  /** Compared with the whole restaurant's total. */
  @Prop({ default: 0, min: 0 })
  minimumStock!: number;

  @Prop({ type: [ZoneMinimumSchema], default: [] })
  zoneMinimums!: ZoneMinimum[];

  @Prop({ default: 0, min: 0 })
  maximumStock!: number;

  @Prop({ default: 0, min: 0 })
  defaultCost!: number;

  @Prop({ default: '' })
  description!: string;

  /** Stock is always stored in baseUnitId; these let staff enter quantities in packs/cases/bags. */
  @Prop({ type: [IngredientUnitConversionSchema], default: [] })
  unitConversions!: IngredientUnitConversion[];

  /** Free-form secondary labels (e.g. "portion", "พนักงาน") on top of the single categoryId. */
  @Prop({ type: [String], default: [], index: true })
  tags!: string[];

  /** Set for consignment stock owned by a third party (e.g. "ไวน์พี่มี่"); null = restaurant-owned. */
  @Prop({ type: String, default: null, index: true })
  consignmentOwner!: string | null;

  /** Who it is normally bought from; null = whoever it was last bought from. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Supplier', default: null })
  preferredSupplierId!: Types.ObjectId | null;

  /** Days between ordering and delivery. */
  @Prop({ default: 1, min: 0 })
  leadTimeDays!: number;

  /** Fresh goods: record an expiry date on receipt and use the soonest first. */
  @Prop({ default: false })
  trackExpiry!: boolean;

  /** Default days until expiry, counted from receipt. */
  @Prop({ type: Number, default: null, min: 0 })
  shelfLifeDays!: number | null;

  @Prop({ enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true })
  status!: 'ACTIVE' | 'INACTIVE';
}

export const IngredientSchema = SchemaFactory.createForClass(Ingredient);
