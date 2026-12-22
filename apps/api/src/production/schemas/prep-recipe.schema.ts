import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type PrepRecipeDocument = HydratedDocument<PrepRecipe>;

@Schema({ _id: false })
export class PrepRecipeLine {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Ingredient',
    required: true,
  })
  ingredientId!: Types.ObjectId;

  /** For one batch, in `unitId`. */
  @Prop({ required: true, min: 0 })
  quantity!: number;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Unit', required: true })
  unitId!: Types.ObjectId;
}

export const PrepRecipeLineSchema =
  SchemaFactory.createForClass(PrepRecipeLine);

/**
 * How the kitchen makes something it then keeps in stock (sauce, chilli paste, broth). The result
 * is an ordinary ingredient, so dishes, counts and requisitions use it like any other.
 */
@Schema({ timestamps: true, collection: 'prepRecipes' })
export class PrepRecipe {
  /** What it makes. One recipe per ingredient. */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Ingredient',
    required: true,
    unique: true,
  })
  ingredientId!: Types.ObjectId;

  /** What one batch gives, in `yieldUnitId`. */
  @Prop({ required: true, min: 0 })
  yieldQuantity!: number;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Unit', required: true })
  yieldUnitId!: Types.ObjectId;

  @Prop({ type: [PrepRecipeLineSchema], required: true })
  lines!: PrepRecipeLine[];

  /** Steps or reminders shown to whoever makes it. */
  @Prop({ type: String, default: null })
  method!: string | null;

  @Prop({ type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' })
  status!: 'ACTIVE' | 'INACTIVE';
}

export const PrepRecipeSchema = SchemaFactory.createForClass(PrepRecipe);
