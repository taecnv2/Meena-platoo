import { Body, Controller, Get, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { PERMISSION_CODES } from '../common/constants/permissions';
import type { RequestUser } from '../common/types/authenticated-request';
import type { PurchaseOrder } from '../purchasing/schemas/purchase-order.schema';
import type { StockSettingsValues } from '../stock-settings/stock-settings.service';
import {
  CreateReorderDto,
  ReorderQueryDto,
  UpdateProcurementSettingsDto,
} from './dto/procurement.dto';
import {
  ProcurementService,
  type PriceComparisonRow,
  type ReorderSuggestions,
} from './procurement.service';

/** Buying is decided for the whole restaurant, so these routes carry no zone scope. */
@Controller('procurement')
export class ProcurementController {
  constructor(private readonly procurementService: ProcurementService) {}

  @RequirePermission(PERMISSION_CODES.PURCHASING_CREATE)
  @Get('reorder')
  getReorder(@Query() query: ReorderQueryDto): Promise<ReorderSuggestions> {
    return this.procurementService.getReorderSuggestions(query.days);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_CREATE)
  @Post('orders')
  createOrders(
    @Body() dto: CreateReorderDto,
    @CurrentUser() user: RequestUser,
  ): Promise<PurchaseOrder[]> {
    return this.procurementService.createOrders(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_READ)
  @Get('prices')
  getPrices(): Promise<PriceComparisonRow[]> {
    return this.procurementService.getPriceComparison();
  }

  @RequirePermission(PERMISSION_CODES.INGREDIENTS_READ)
  @Get('settings')
  getSettings(): Promise<StockSettingsValues> {
    return this.procurementService.getSettings();
  }

  @RequirePermission(PERMISSION_CODES.INGREDIENTS_UPDATE)
  @Patch('settings')
  updateSettings(
    @Body() dto: UpdateProcurementSettingsDto,
    @CurrentUser() user: RequestUser,
  ): Promise<{ updated: number }> {
    return this.procurementService.updateSettings(dto, user.id);
  }
}
