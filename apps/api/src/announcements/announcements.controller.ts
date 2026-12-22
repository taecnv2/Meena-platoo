import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { RequestUser } from '../common/types/authenticated-request';
import {
  AnnouncementsService,
  type AnnouncementState,
} from './announcements.service';
import { MarkAnnouncementsReadDto } from './dto/mark-announcements-read.dto';

/** Open to any signed-in user: it only reads and writes the caller's own acknowledgements. */
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcementsService: AnnouncementsService) {}

  @Get('state')
  getState(@CurrentUser() user: RequestUser): Promise<AnnouncementState> {
    return this.announcementsService.getState(user.id);
  }

  @Post('read')
  async markRead(
    @CurrentUser() user: RequestUser,
    @Body() dto: MarkAnnouncementsReadDto,
  ): Promise<{ success: true }> {
    await this.announcementsService.markRead(user.id, dto.ids);
    return { success: true };
  }
}
