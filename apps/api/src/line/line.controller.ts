import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { RequestUser } from '../common/types/authenticated-request';
import { CreateLineRecipientDto, UpdateLineSettingsDto } from './dto/line.dto';
import { LineClientService } from './line-client.service';
import type { SummarySection } from './line-summary.service';
import {
  LineService,
  type LineOverview,
  type LineRecipientView,
  type LineSettingsValues,
} from './line.service';
import {
  LINE_SEND_TIMES,
  type LineSendTime,
} from './schemas/line-settings.schema';

@Controller('line')
export class LineController {
  constructor(
    private readonly lineService: LineService,
    private readonly client: LineClientService,
  ) {}

  @RequirePermission(PERMISSION_CODES.LINE_MANAGE)
  @Get()
  getOverview(): Promise<LineOverview> {
    return this.lineService.getOverview();
  }

  @RequirePermission(PERMISSION_CODES.LINE_MANAGE)
  @Get('preview')
  getPreview(@Query('sendTime') sendTime: string): Promise<SummarySection[]> {
    if (!LINE_SEND_TIMES.includes(sendTime as LineSendTime)) {
      throw new BadRequestException('เวลาส่งไม่ถูกต้อง');
    }
    return this.lineService.getPreview(sendTime as LineSendTime);
  }

  @RequirePermission(PERMISSION_CODES.LINE_MANAGE)
  @Patch('settings')
  updateSettings(
    @Body() dto: UpdateLineSettingsDto,
    @CurrentUser() user: RequestUser,
  ): Promise<LineSettingsValues> {
    return this.lineService.updateSettings(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.LINE_MANAGE)
  @Post('recipients')
  addRecipient(
    @Body() dto: CreateLineRecipientDto,
    @CurrentUser() user: RequestUser,
  ): Promise<LineRecipientView> {
    return this.lineService.addRecipient(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.LINE_MANAGE)
  @Post('recipients/:id/code')
  renewCode(@Param('id') id: string): Promise<LineRecipientView> {
    return this.lineService.renewCode(id);
  }

  @RequirePermission(PERMISSION_CODES.LINE_MANAGE)
  @Post('recipients/:id/test')
  sendTest(@Param('id') id: string): Promise<LineRecipientView> {
    return this.lineService.sendTest(id);
  }

  @RequirePermission(PERMISSION_CODES.LINE_MANAGE)
  @Delete('recipients/:id')
  removeRecipient(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<{ deleted: true }> {
    return this.lineService.removeRecipient(id, user.id);
  }

  /** Public because LINE calls it; anything without LINE's signature is refused. */
  @Public()
  @HttpCode(200)
  @Post('webhook')
  async webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-line-signature') signature?: string,
  ): Promise<{ ok: true }> {
    if (
      !request.rawBody ||
      !this.client.verifySignature(request.rawBody, signature)
    ) {
      throw new UnauthorizedException('ลายเซ็นไม่ถูกต้อง');
    }
    const { events } = request.body as {
      events?: Parameters<LineService['handleWebhook']>[0];
    };
    await this.lineService.handleWebhook(events ?? []);
    return { ok: true };
  }
}
