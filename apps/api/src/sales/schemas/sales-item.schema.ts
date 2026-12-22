import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { SALES_LINE_KINDS, type SalesLineKind } from './sales-day.schema';

export type SalesItemDocument = HydratedDocument<SalesItem>;

/** Remembers what a name in the sales file means, so it is asked about only once. */
@Schema({ timestamps: true, collection: 'salesItems' })
export class SalesItem {
  @Prop({ required: true, unique: true })
  nameKey!: string;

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

  /** INGREDIENT: the unit one sale takes; null = the base unit. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Unit', default: null })
  unitId!: Types.ObjectId | null;

  /** INGREDIENT: where it is taken from; null = the front of house. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Zone', default: null })
  zoneId!: Types.ObjectId | null;

  /** Price per unit the last time it was sold; pre-fills the manual entry screen. */
  @Prop({ default: 0, min: 0 })
  lastPrice!: number;
}

export const SalesItemSchema = SchemaFactory.createForClass(SalesItem);
