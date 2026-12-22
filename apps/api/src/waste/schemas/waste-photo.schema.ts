import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { LOG_RETENTION_SECONDS } from '../../common/constants/retention';

export type WastePhotoDocument = HydratedDocument<WastePhoto>;

export const WASTE_PHOTO_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export type WastePhotoType = (typeof WASTE_PHOTO_TYPES)[number];

/**
 * The picture taken when waste was reported. Kept apart from Waste so lists stay light, and
 * deleted by a TTL index after LOG_RETENTION_DAYS: the waste record itself is never deleted.
 */
@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'wastePhotos',
})
export class WastePhoto {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, unique: true })
  wasteId!: Types.ObjectId;

  @Prop({ type: String, enum: WASTE_PHOTO_TYPES, required: true })
  contentType!: WastePhotoType;

  /** Base64, as it was sent and as it is returned. */
  @Prop({ required: true })
  data!: string;
}

export const WastePhotoSchema = SchemaFactory.createForClass(WastePhoto);
WastePhotoSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: LOG_RETENTION_SECONDS },
);
