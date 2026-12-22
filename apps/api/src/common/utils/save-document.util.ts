import { ConflictException } from '@nestjs/common';
import { ClientSession, Error as MongooseError } from 'mongoose';

export const ALREADY_HANDLED_MESSAGE =
  'รายการนี้ถูกจัดการไปแล้ว กรุณาโหลดหน้าใหม่';

/**
 * Saves a document whose schema has `optimisticConcurrency`: when someone else changed it since
 * it was read, the save is refused with a 409 instead of overwriting their decision.
 */
export async function saveOrConflict(
  document: {
    save: (options?: { session: ClientSession }) => Promise<unknown>;
  },
  session?: ClientSession,
): Promise<void> {
  try {
    await (session ? document.save({ session }) : document.save());
  } catch (error) {
    if (error instanceof MongooseError.VersionError) {
      throw new ConflictException(ALREADY_HANDLED_MESSAGE);
    }
    throw error;
  }
}
