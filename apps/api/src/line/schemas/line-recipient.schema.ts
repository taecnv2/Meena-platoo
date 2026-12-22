import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type LineRecipientDocument = HydratedDocument<LineRecipient>;

/** OWNER sees money; PURCHASING gets neither sales nor cost. */
export const LINE_AUDIENCES = ['OWNER', 'PURCHASING'] as const;
export type LineAudience = (typeof LINE_AUDIENCES)[number];

/** A LINE chat that receives the summary, connected by typing `linkCode` in that chat. */
@Schema({ timestamps: true, collection: 'lineRecipients' })
export class LineRecipient {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ type: String, enum: LINE_AUDIENCES, required: true })
  audience!: LineAudience;

  /** LINE's user/group id; null until the chat is connected. */
  @Prop({ type: String, default: null, index: true })
  targetId!: string | null;

  @Prop({ type: String, default: null, index: true })
  linkCode!: string | null;

  @Prop({ type: Date, default: null })
  linkCodeExpiresAt!: Date | null;

  @Prop({ type: Date, default: null })
  lastSentAt!: Date | null;

  @Prop({ type: String, default: null })
  lastError!: string | null;
}

export const LineRecipientSchema = SchemaFactory.createForClass(LineRecipient);
