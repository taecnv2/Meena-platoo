import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type LineSettingsDocument = HydratedDocument<LineSettings>;

export const LINE_TOPICS = [
  'SALES',
  'REORDER',
  'EXPIRY',
  'OVERUSE',
  'APPROVALS',
] as const;
export type LineTopic = (typeof LINE_TOPICS)[number];

export const LINE_SEND_TIMES = ['07:00', '09:00', '22:30'] as const;
export type LineSendTime = (typeof LINE_SEND_TIMES)[number];

/** One document for the whole restaurant, always with `key: 'default'`. */
@Schema({ timestamps: true, collection: 'lineSettings' })
export class LineSettings {
  @Prop({ required: true, unique: true, default: 'default' })
  key!: string;

  @Prop({ default: false })
  isEnabled!: boolean;

  @Prop({ type: String, enum: LINE_SEND_TIMES, default: '07:00' })
  sendTime!: LineSendTime;

  @Prop({
    type: [String],
    enum: LINE_TOPICS,
    default: ['SALES', 'REORDER', 'EXPIRY', 'OVERUSE'],
  })
  topics!: LineTopic[];
}

export const LineSettingsSchema = SchemaFactory.createForClass(LineSettings);
