import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type AnnouncementReadDocument = HydratedDocument<AnnouncementRead>;

/**
 * One announcement one user has acknowledged. The text lives in the web app
 * (features/announcements). Never expires: deleting a row would show the announcement again.
 */
@Schema({ collection: 'announcementReads' })
export class AnnouncementRead {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ required: true })
  announcementId!: string;

  @Prop({ type: Date, required: true })
  readAt!: Date;
}

export const AnnouncementReadSchema =
  SchemaFactory.createForClass(AnnouncementRead);
AnnouncementReadSchema.index(
  { userId: 1, announcementId: 1 },
  { unique: true },
);
