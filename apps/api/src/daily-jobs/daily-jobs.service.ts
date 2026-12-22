import { isDuplicateKeyError } from '../common/utils/mongo-error.util';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { DailyJob, type DailyJobDocument } from './schemas/daily-job.schema';

@Injectable()
export class DailyJobsService {
  constructor(
    @InjectModel(DailyJob.name)
    private readonly dailyJobModel: Model<DailyJobDocument>,
  ) {}

  /** True for exactly one caller per key, however many server processes ask. */
  async claim(key: string): Promise<boolean> {
    // Cheap check first; the unique index settles a race between two processes.
    if (await this.dailyJobModel.exists({ key })) {
      return false;
    }
    try {
      await this.dailyJobModel.create({ key });
      return true;
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        return false;
      }
      throw error;
    }
  }
}
