import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DailyJobsService } from './daily-jobs.service';
import { DailyJob, DailyJobSchema } from './schemas/daily-job.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: DailyJob.name, schema: DailyJobSchema },
    ]),
  ],
  providers: [DailyJobsService],
  exports: [DailyJobsService],
})
export class DailyJobsModule {}
