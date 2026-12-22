import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';
import {
  AnnouncementRead,
  AnnouncementReadSchema,
} from './schemas/announcement-read.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AnnouncementRead.name, schema: AnnouncementReadSchema },
    ]),
  ],
  controllers: [AnnouncementsController],
  providers: [AnnouncementsService],
})
export class AnnouncementsModule {}
