import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type StockLotDocument = HydratedDocument<StockLot>;

/**
 * Part of a ZoneStock quantity whose expiry date is known. ZoneStock stays the source of truth for
 * "how much": lots of one ingredient + zone never add up to more than it, and whatever they don't
 * cover is undated stock (from before tracking started, or found in a count). Written only by
 * StockLotsService, inside the transaction that moves the ZoneStock. Empty lots are removed; the
 * movements keep which dates were taken.
 */
@Schema({ timestamps: true, collection: 'stockLots' })
export class StockLot {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Ingredient',
    required: true,
  })
  ingredientId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Zone', required: true })
  zoneId!: Types.ObjectId;

  /** 'YYYY-MM-DD', usable through the end of that day. */
  @Prop({ required: true })
  expiresOn!: string;

  /** 'YYYY-MM-DD' the goods first entered the restaurant; kept when they move between zones. */
  @Prop({ required: true })
  receivedOn!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Supplier', default: null })
  supplierId!: Types.ObjectId | null;

  /** In the ingredient's base unit. */
  @Prop({ required: true, min: 0 })
  quantity!: number;
}

export const StockLotSchema = SchemaFactory.createForClass(StockLot);
StockLotSchema.index({ ingredientId: 1, zoneId: 1, expiresOn: 1 });
StockLotSchema.index({ zoneId: 1, expiresOn: 1 });
