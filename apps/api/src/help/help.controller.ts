import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { RequestUser } from '../common/types/authenticated-request';
import { AskHelpDto } from './dto/ask-help.dto';
import { HelpService } from './help.service';
import type { HelpAnswer, HelpSuggestion } from './help.service';

/**
 * In-app "how do I ...?" chat. Open to every signed-in user (JwtAuthGuard only):
 * it reads the help guide, never business data, and changes nothing.
 */
@Controller('help')
export class HelpController {
  constructor(private readonly helpService: HelpService) {}

  @Get('topics')
  getTopics(@CurrentUser() user: RequestUser): HelpSuggestion[] {
    return this.helpService.getTopics(user);
  }

  @Post('ask')
  @HttpCode(200)
  ask(
    @Body() dto: AskHelpDto,
    @CurrentUser() user: RequestUser,
  ): Promise<HelpAnswer> {
    return this.helpService.ask(dto, user);
  }
}
