import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type RecipeDocument = HydratedDocument<Recipe>;

/** What one dish uses, in whatever unit the cook thinks in. */
@Schema({ _id: false })
export class RecipeLine {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Ingredient',
    required: true,
    index: true,
  })
  ingredientId!: Types.ObjectId;

  @Prop({ required: true, min: 0 })
  quantity!: number;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Unit', required: true })
  unitId!: Types.ObjectId;
}

export const RecipeLineSchema = SchemaFactory.createForClass(RecipeLine);

/**
 * A dish on the menu with its selling price and ingredients per serving. Editing it only affects
 * sales recorded afterwards: each sales day keeps its own copy of usage and cost.
 */
@Schema({ timestamps: true, collection: 'recipes' })
export class Recipe {
  @Prop({ required: true, trim: true })
  name!: string;

  /** Normalized name (see nameKey) used to match the names in a sales file. */
  @Prop({ required: true, unique: true })
  nameKey!: string;

  @Prop({ required: true, min: 0 })
  sellingPrice!: number;

  /** Where its ingredients are taken from; null = the kitchen. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Zone', default: null })
  zoneId!: Types.ObjectId | null;

  @Prop({ type: [RecipeLineSchema], default: [] })
  lines!: RecipeLine[];

  @Prop({ enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true })
  status!: 'ACTIVE' | 'INACTIVE';
}

export const RecipeSchema = SchemaFactory.createForClass(Recipe);
