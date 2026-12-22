import { HttpException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { isDuplicateKeyError } from '../common/utils/mongo-error.util';
import {
  LoginAttempt,
  LoginAttemptDocument,
} from './schemas/login-attempt.schema';

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
/** Not 429: the web takes that for the hosting layer being busy and sends the sign-in again. */
const HTTP_LOCKED = 423;

/**
 * Slows down password guessing: 10 tries per username, then nothing until 15 minutes after the first.
 * Counted by name, not address: behind the hosting proxies the caller's address can be made up.
 */
@Injectable()
export class LoginAttemptsService {
  constructor(
    @InjectModel(LoginAttempt.name)
    private readonly attemptModel: Model<LoginAttemptDocument>,
  ) {}

  /** Counts a try before the password is checked, so guesses sent at once cannot slip through. */
  async register(username: string): Promise<void> {
    const attempt = await this.increment(username.toLowerCase());
    if (attempt.count > MAX_ATTEMPTS) {
      const minutes = Math.max(
        1,
        Math.ceil((attempt.expiresAt.getTime() - Date.now()) / 60_000),
      );
      throw new HttpException(
        `ใส่รหัสผ่านผิดหลายครั้งเกินไป ลองใหม่ได้ในอีก ${minutes} นาที หรือให้เจ้าของร้านรีเซ็ตรหัสผ่านให้`,
        HTTP_LOCKED,
      );
    }
  }

  /** After a successful sign-in or a password reset. */
  async clear(username: string): Promise<void> {
    await this.attemptModel.deleteOne({ _id: username.toLowerCase() });
  }

  private async increment(key: string): Promise<LoginAttempt> {
    try {
      return await this.upsert(key);
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
      // Two first tries at once: the other one created the row.
      return this.upsert(key);
    }
  }

  private upsert(key: string): Promise<LoginAttempt> {
    const now = new Date();
    // The TTL index may remove a finished row a minute late, so the time is checked here too.
    const isCounting = { $gt: ['$expiresAt', now] };
    return this.attemptModel
      .findOneAndUpdate(
        { _id: key },
        [
          {
            $set: {
              count: { $cond: [isCounting, { $add: ['$count', 1] }, 1] },
              expiresAt: {
                $cond: [
                  isCounting,
                  '$expiresAt',
                  new Date(now.getTime() + WINDOW_MS),
                ],
              },
            },
          },
        ],
        { upsert: true, returnDocument: 'after', updatePipeline: true },
      )
      .lean<LoginAttempt>()
      .orFail();
  }
}
