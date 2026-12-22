import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type SalesDayDocument = HydratedDocument<SalesDay>;

export const SALES_LINE_KINDS = ['RECIPE', 'INGREDIENT', 'IGNORE'] as const;
/** RECIPE: a dish; INGREDIENT: sold as is (a bottle of beer); IGNORE: takes no stock. */
export type SalesLineKind = (typeof SALES_LINE_KINDS)[number];

/** What a line should have used by the recipe of that day, in base units. */
@Schema({ _id: false })
export class SalesUsage {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Ingredient',
    required: true,
  })
  ingredientId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Zone', required: true })
  zoneId!: Types.ObjectId;

  @Prop({ required: true, min: 0 })
  quantity!: number;

  @Prop({ required: true })
  unit!: string;
}
const SalesUsageSchema = SchemaFactory.createForClass(SalesUsage);

@Schema({ _id: false })
export class SalesLine {
  /** As written in the sales file. */
  @Prop({ required: true })
  name!: string;

  @Prop({ type: String, enum: SALES_LINE_KINDS, required: true })
  kind!: SalesLineKind;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Recipe', default: null })
  recipeId!: Types.ObjectId | null;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Ingredient',
    default: null,
  })
  ingredientId!: Types.ObjectId | null;

  @Prop({ required: true, min: 0 })
  quantity!: number;

  @Prop({ required: true, min: 0 })
  amount!: number;

  /** Ingredient cost of the whole line at that day's prices. */
  @Prop({ required: true, min: 0 })
  cost!: number;

  @Prop({ type: [SalesUsageSchema], default: [] })
  usages!: SalesUsage[];
}
const SalesLineSchema = SchemaFactory.createForClass(SalesLine);

@Schema({ _id: false })
export class SalesShortage {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Ingredient',
    required: true,
  })
  ingredientId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Zone', required: true })
  zoneId!: Types.ObjectId;

  @Prop({ required: true, min: 0 })
  quantity!: number;

  @Prop({ required: true })
  unit!: string;
}
const SalesShortageSchema = SchemaFactory.createForClass(SalesShortage);

/**
 * One day's sales. Lines keep their own copy of usage and cost, so later recipe or price changes
 * never rewrite the past. Cancelling keeps the record and lets the day be entered again.
 */
@Schema({ timestamps: true, collection: 'salesDays' })
export class SalesDay {
  /** 'YYYY-MM-DD' in restaurant time. */
  @Prop({ required: true })
  date!: string;

  @Prop({ type: String, enum: ['FILE', 'MANUAL'], required: true })
  source!: 'FILE' | 'MANUAL';

  @Prop({ type: String, default: null })
  fileName!: string | null;

  @Prop({ type: String, enum: ['ACTIVE', 'CANCELLED'], default: 'ACTIVE' })
  status!: 'ACTIVE' | 'CANCELLED';

  @Prop({ type: [SalesLineSchema], default: [] })
  lines!: SalesLine[];

  @Prop({ required: true, min: 0 })
  totalAmount!: number;

  /** Needed by the recipes but not in stock, so not deducted. */
  @Prop({ type: [SalesShortageSchema], default: [] })
  shortages!: SalesShortage[];

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  recordedBy!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  cancelledBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  cancelledAt!: Date | null;

  @Prop({ type: String, default: null })
  cancelReason!: string | null;
}

export const SalesDaySchema = SchemaFactory.createForClass(SalesDay);
/** One live record per day: the guard against importing the same day twice. */
SalesDaySchema.index(
  { date: 1 },
  { unique: true, partialFilterExpression: { status: 'ACTIVE' } },
);
SalesDaySchema.index({ createdAt: -1 });
