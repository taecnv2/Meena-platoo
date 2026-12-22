import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type RequisitionTemplateDocument = HydratedDocument<RequisitionTemplate>;

@Schema({ _id: false })
export class RequisitionTemplateItem {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Ingredient',
    required: true,
  })
  ingredientId!: Types.ObjectId;

  @Prop({ required: true, min: 0 })
  quantity!: number;

  /** Unit `quantity` was keyed in; null = the ingredient's base unit. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Unit', default: null })
  unitId!: Types.ObjectId | null;
}

const RequisitionTemplateItemSchema = SchemaFactory.createForClass(
  RequisitionTemplateItem,
);

/** A saved list a zone requests again and again (e.g. "ชุดเปิดร้านเช้า"). Never moves stock. */
@Schema({ timestamps: true, collection: 'requisitionTemplates' })
export class RequisitionTemplate {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Zone', required: true })
  toZoneId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Zone', required: true })
  fromZoneId!: Types.ObjectId;

  @Prop({ type: [RequisitionTemplateItemSchema], required: true })
  items!: RequisitionTemplateItem[];

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;
}

export const RequisitionTemplateSchema =
  SchemaFactory.createForClass(RequisitionTemplate);
RequisitionTemplateSchema.index({ toZoneId: 1, name: 1 }, { unique: true });
