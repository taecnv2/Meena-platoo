import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type IngredientBarcodeDocument = HydratedDocument<IngredientBarcode>;

/** A printed barcode and what one scan of it stands for: 1 bottle, or a case of 12. */
@Schema({ timestamps: true, collection: 'ingredientBarcodes' })
export class IngredientBarcode {
  @Prop({ required: true, unique: true })
  code!: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Ingredient',
    required: true,
    index: true,
  })
  ingredientId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Unit', required: true })
  unitId!: Types.ObjectId;
}

export const IngredientBarcodeSchema =
  SchemaFactory.createForClass(IngredientBarcode);
