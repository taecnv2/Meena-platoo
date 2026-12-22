import { Module } from '@nestjs/common';
import { HelpAiService } from './help-ai.service';
import { HelpController } from './help.controller';
import { HelpService } from './help.service';

@Module({
  controllers: [HelpController],
  providers: [HelpService, HelpAiService],
})
export class HelpModule {}
