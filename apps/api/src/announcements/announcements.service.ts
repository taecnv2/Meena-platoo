import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { isDuplicateKeyError } from '../common/utils/mongo-error.util';
import {
  AnnouncementRead,
  AnnouncementReadDocument,
} from './schemas/announcement-read.schema';

export interface AnnouncementState {
  readIds: string[];
  /** Announcements up to this day are not news to the account. */
  accountCreatedAt: Date;
}

@Injectable()
export class AnnouncementsService {
  constructor(
    @InjectModel(AnnouncementRead.name)
    private readonly readModel: Model<AnnouncementReadDocument>,
  ) {}

  async getState(userId: string): Promise<AnnouncementState> {
    const reads = await this.readModel
      .find({ userId })
      .select('announcementId')
      .lean();
    return {
      readIds: reads.map((read) => read.announcementId),
      accountCreatedAt: new Types.ObjectId(userId).getTimestamp(),
    };
  }

  async markRead(userId: string, ids: string[]): Promise<void> {
    const user = new Types.ObjectId(userId);
    const readAt = new Date();
    try {
      await this.readModel.bulkWrite(
        ids.map((announcementId) => ({
          updateOne: {
            filter: { userId: user, announcementId },
            update: { $setOnInsert: { readAt } },
            upsert: true,
          },
        })),
        { ordered: false },
      );
    } catch (error) {
      // Another tab saved the same announcement at the same moment: it is read either way.
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
    }
  }
}
