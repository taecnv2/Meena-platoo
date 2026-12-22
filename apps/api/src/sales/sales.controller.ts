import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { RequestUser } from '../common/types/authenticated-request';
import { CancelSalesDto, SalesDto } from './dto/sales.dto';
import {
  SalesService,
  type SalesDaySummary,
  type SalesPreview,
  type SellableItem,
} from './sales.service';
import type { SalesDay } from './schemas/sales-day.schema';

/** Zone scope is enforced per deducted item inside SalesService: one day can touch several zones. */
@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @RequirePermission(PERMISSION_CODES.SALES_READ)
  @Get()
  findAll(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ): Promise<SalesDaySummary[]> {
    return this.salesService.findAll(dateFrom, dateTo);
  }

  @RequirePermission(PERMISSION_CODES.SALES_CREATE)
  @Get('items')
  getSellable(): Promise<SellableItem[]> {
    return this.salesService.getSellable();
  }

  @RequirePermission(PERMISSION_CODES.SALES_READ)
  @Get(':id')
  findById(@Param('id') id: string): Promise<SalesDay> {
    return this.salesService.findById(id);
  }

  @RequirePermission(PERMISSION_CODES.SALES_CREATE)
  @Post('preview')
  preview(
    @Body() dto: SalesDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SalesPreview> {
    return this.salesService.preview(dto, user);
  }

  @RequirePermission(PERMISSION_CODES.SALES_CREATE)
  @Post()
  create(
    @Body() dto: SalesDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SalesDay> {
    return this.salesService.create(dto, user);
  }

  @RequirePermission(PERMISSION_CODES.SALES_CANCEL)
  @Post(':id/cancel')
  cancel(
    @Param('id') id: string,
    @Body() dto: CancelSalesDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SalesDay> {
    return this.salesService.cancel(id, dto.reason, user);
  }
}
