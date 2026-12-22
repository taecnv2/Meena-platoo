import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import type { Types } from 'mongoose';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { ZoneScope } from '../common/decorators/zone-scope.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PERMISSION_CODES } from '../common/constants/permissions';
import type { RequestUser } from '../common/types/authenticated-request';
import { ExportService, type ExportFormat } from '../export/export.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import { Ingredient } from '../ingredients/schemas/ingredient.schema';
import { UnitsService } from '../units/units.service';
import { Unit } from '../units/schemas/unit.schema';
import { ZonesService } from '../zones/zones.service';
import { Zone } from '../zones/schemas/zone.schema';
import { StockMovement } from '../stock-movements/schemas/stock-movement.schema';
import {
  BaseUnitChangeService,
  type BaseUnitChangePlan,
} from './base-unit-change.service';
import { AdjustmentDto } from './dto/adjustment.dto';
import { BaseUnitChangeDto } from './dto/base-unit-change.dto';
import { BulkStockInDto, BulkStockOutDto } from './dto/bulk-stock.dto';
import { StockInDto } from './dto/stock-in.dto';
import { StockOutDto } from './dto/stock-out.dto';
import {
  StockOverviewService,
  type StockOverview,
} from './stock-overview.service';
import { DateStockDto, SetLotExpiryDto } from './dto/stock-lot.dto';
import { ZoneUsageQueryDto } from './dto/zone-usage-query.dto';
import { InventoryService } from './inventory.service';
import {
  UsageForecastService,
  type ZoneMinimumSuggestion,
} from './usage-forecast.service';
import {
  StockExpiryService,
  type ExpiryOverview,
} from './stock-expiry.service';
import { StockLotsService } from './stock-lots.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { ZoneStock } from './schemas/zone-stock.schema';
import { buildZoneStockExportColumns } from './zone-stock-export.columns';

/** `findAll()` return types drop `_id` from their declared signature even though `.lean()`
 * results always carry it -- see the same pattern in reports.service.ts. */
type WithId<T> = T & { _id: Types.ObjectId };

@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly ingredientsService: IngredientsService,
    private readonly zonesService: ZonesService,
    private readonly unitsService: UnitsService,
    private readonly exportService: ExportService,
    private readonly baseUnitChangeService: BaseUnitChangeService,
    private readonly stockOverviewService: StockOverviewService,
    private readonly stockExpiryService: StockExpiryService,
    private readonly stockLotsService: StockLotsService,
    private readonly auditLogsService: AuditLogsService,
    private readonly usageForecastService: UsageForecastService,
  ) {}

  /** One row per ingredient (empty ones included): quantity by zone, status, days left, last price. */
  @RequirePermission(PERMISSION_CODES.INVENTORY_READ)
  @Get('overview')
  getOverview(@CurrentUser() user: RequestUser): Promise<StockOverview> {
    return this.stockOverviewService.getOverview({
      zoneIds: user.isSuperScope ? undefined : user.zoneIds,
    });
  }

  /** How much one zone uses a day, and the minimum that suggests. */
  @RequirePermission(PERMISSION_CODES.INVENTORY_READ)
  @ZoneScope({ source: 'query', field: 'zoneId' })
  @Get('zone-usage')
  getZoneUsage(
    @Query() { zoneId }: ZoneUsageQueryDto,
  ): Promise<ZoneMinimumSuggestion[]> {
    return this.usageForecastService.getZoneMinimumSuggestions(zoneId);
  }

  /** Dated stock, soonest expiry first, plus tracked stock that still has no date. */
  @RequirePermission(PERMISSION_CODES.INVENTORY_READ)
  @Get('lots')
  getLots(@CurrentUser() user: RequestUser): Promise<ExpiryOverview> {
    return this.stockExpiryService.getOverview(
      user.isSuperScope ? undefined : user.zoneIds,
    );
  }

  @RequirePermission(PERMISSION_CODES.INVENTORY_ADJUST)
  @ZoneScope({ source: 'body', field: 'zoneId' })
  @Post('lots')
  async dateStock(
    @Body() dto: DateStockDto,
    @CurrentUser() user: RequestUser,
  ): Promise<{ success: true }> {
    await this.inventoryService.dateUndatedStock(dto);
    await this.auditLogsService.log({
      userId: user.id,
      action: 'STOCK_EXPIRY_SET',
      entity: 'Ingredient',
      entityId: dto.ingredientId,
      after: { ...dto },
    });
    return { success: true };
  }

  @RequirePermission(PERMISSION_CODES.INVENTORY_ADJUST)
  @ZoneScope({
    source: 'entity',
    field: 'zoneId',
    lookupService: StockLotsService,
  })
  @Patch('lots/:id')
  async setLotExpiry(
    @Param('id') id: string,
    @Body() dto: SetLotExpiryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<{ success: true }> {
    const { before, lot } = await this.stockLotsService.setExpiry(
      id,
      dto.expiresOn,
    );
    await this.auditLogsService.log({
      userId: user.id,
      action: 'STOCK_EXPIRY_CHANGED',
      entity: 'Ingredient',
      entityId: lot.ingredientId.toString(),
      before: { zoneId: lot.zoneId, expiresOn: before },
      after: {
        zoneId: lot.zoneId,
        expiresOn: dto.expiresOn,
        quantity: lot.quantity,
        reason: dto.reason,
      },
    });
    return { success: true };
  }

  @RequirePermission(PERMISSION_CODES.INVENTORY_READ)
  @ZoneScope({ source: 'query', field: 'zoneId', optional: true })
  @Get('balances')
  findBalances(
    @CurrentUser() user: RequestUser,
    @Query('zoneId') zoneId?: string,
    @Query('ingredientId') ingredientId?: string,
  ): Promise<ZoneStock[]> {
    return this.inventoryService.findBalances({
      zoneId,
      ingredientId,
      zoneIds: user.isSuperScope ? undefined : user.zoneIds,
    });
  }

  @RequirePermission(PERMISSION_CODES.INVENTORY_EXPORT)
  @ZoneScope({ source: 'query', field: 'zoneId', optional: true })
  @Get('balances/export')
  async exportBalances(
    @Query('format') format: ExportFormat,
    @CurrentUser() user: RequestUser,
    @Query('zoneId') zoneId?: string,
    @Query('ingredientId') ingredientId?: string,
  ): Promise<StreamableFile> {
    const [rows, ingredients, zones, units] = await Promise.all([
      this.inventoryService.findBalances({
        zoneId,
        ingredientId,
        zoneIds: user.isSuperScope ? undefined : user.zoneIds,
      }),
      this.ingredientsService.findAll(),
      this.zonesService.findAll(),
      this.unitsService.findAll(),
    ]);
    const ingredientMap = new Map(
      (ingredients as Array<WithId<Ingredient>>).map((i) => [
        i._id.toString(),
        i,
      ]),
    );
    const zoneMap = new Map(
      (zones as Array<WithId<Zone>>).map((z) => [z._id.toString(), z.name]),
    );
    const unitMap = new Map(
      (units as Array<WithId<Unit>>).map((u) => [u._id.toString(), u.name]),
    );
    const buffer = await this.exportService.toFile(
      format,
      rows,
      buildZoneStockExportColumns(ingredientMap, zoneMap, unitMap),
      {
        title: 'สต๊อกคงเหลือ',
        generatedAt: new Date(),
        generatedBy: user.username,
      },
    );
    return this.exportService.streamableFile(
      buffer,
      'inventory-balances',
      format,
    );
  }

  @RequirePermission(PERMISSION_CODES.INVENTORY_CREATE)
  @ZoneScope({ source: 'body', field: 'zoneId' })
  @Post('stock-in')
  stockIn(
    @Body() dto: StockInDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StockMovement> {
    return this.inventoryService.stockIn(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.INVENTORY_CREATE)
  @ZoneScope({ source: 'body', field: 'zoneId' })
  @Post('stock-out')
  stockOut(
    @Body() dto: StockOutDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StockMovement> {
    return this.inventoryService.stockOut(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.INVENTORY_CREATE)
  @ZoneScope({ source: 'body', field: 'zoneId' })
  @Post('stock-in/bulk')
  stockInBulk(
    @Body() dto: BulkStockInDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StockMovement[]> {
    return this.inventoryService.stockInBulk(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.INVENTORY_CREATE)
  @ZoneScope({ source: 'body', field: 'zoneId' })
  @Post('stock-out/bulk')
  stockOutBulk(
    @Body() dto: BulkStockOutDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StockMovement[]> {
    return this.inventoryService.stockOutBulk(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.INVENTORY_ADJUST)
  @ZoneScope({ source: 'body', field: 'zoneId' })
  @Post('adjust')
  adjust(
    @Body() dto: AdjustmentDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StockMovement> {
    return this.inventoryService.adjust(dto, user.id);
  }

  /**
   * Changes an ingredient's base unit and converts its stock in every zone. Not a single-zone
   * route, so @ZoneScope can't express it: the service requires access to every zone that
   * holds stock (and inventory.adjust) when any exists.
   */
  @RequirePermission(PERMISSION_CODES.INGREDIENTS_UPDATE)
  @Post('base-unit-change')
  changeBaseUnit(
    @Body() dto: BaseUnitChangeDto,
    @CurrentUser() user: RequestUser,
  ): Promise<BaseUnitChangePlan> {
    return this.baseUnitChangeService.change(dto, user);
  }
}
