import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type LoginAttemptDocument = HydratedDocument<LoginAttempt>;

/** Sign-ins tried with one username since the last success, kept until `expiresAt`. */
@Schema({ collection: 'loginAttempts', versionKey: false })
export class LoginAttempt {
  /** The username in lower case, whether or not such a user exists. */
  @Prop({ type: String, required: true })
  _id!: string;

  @Prop({ required: true })
  count!: number;

  /** TTL index: MongoDB removes the document automatically at this timestamp. */
  @Prop({ required: true, expires: 0 })
  expiresAt!: Date;
}

export const LoginAttemptSchema = SchemaFactory.createForClass(LoginAttempt);
