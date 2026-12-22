import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';
import type { CountRound } from '../../stock-counts/count-rounds.util';

export type StockSettingsDocument = HydratedDocument<StockSettings>;

export const DEFAULT_PRICE_ALERT_PERCENT = 10;
export const DEFAULT_EXPIRY_WARNING_DAYS = 3;
export const DEFAULT_FOOD_COST_TARGET_PERCENT = 35;

/** One document for the whole restaurant, always with `key: 'default'`. */
@Schema({ timestamps: true, collection: 'stockSettings' })
export class StockSettings {
  @Prop({ required: true, unique: true, default: 'default' })
  key!: string;

  /** Alert when a purchase costs this many % more than the supplier's last few prices. */
  @Prop({ default: DEFAULT_PRICE_ALERT_PERCENT, min: 1 })
  priceAlertPercent!: number;

  /** Goods expiring within this many days are "expiring soon". */
  @Prop({ default: DEFAULT_EXPIRY_WARNING_DAYS, min: 0 })
  expiryWarningDays!: number;

  /** Ingredient cost should stay at or under this % of a dish's selling price. */
  @Prop({ default: DEFAULT_FOOD_COST_TARGET_PERCENT, min: 1, max: 100 })
  foodCostTargetPercent!: number;

  /** What to count how often; null until the restaurant sets it. Read by CountRoundsService. */
  @Prop({ type: [MongooseSchema.Types.Mixed], default: null })
  countRounds!: CountRound[] | null;
}

export const StockSettingsSchema = SchemaFactory.createForClass(StockSettings);
