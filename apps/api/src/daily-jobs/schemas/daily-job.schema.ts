import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type DailyJobDocument = HydratedDocument<DailyJob>;

const KEEP_SECONDS = 30 * 24 * 60 * 60;

/** Claims a once-a-day job: the unique key lets only one server process run it. */
@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'dailyJobs',
})
export class DailyJob {
  /** '<job>:YYYY-MM-DD' */
  @Prop({ required: true, unique: true })
  key!: string;
}

export const DailyJobSchema = SchemaFactory.createForClass(DailyJob);
DailyJobSchema.index({ createdAt: 1 }, { expireAfterSeconds: KEEP_SECONDS });
