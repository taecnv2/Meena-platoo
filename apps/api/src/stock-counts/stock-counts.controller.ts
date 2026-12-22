import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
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
import { ZonesService } from '../zones/zones.service';
import { Zone } from '../zones/schemas/zone.schema';
import { CountRoundsService } from './count-rounds.service';
import type { CountRound, CountScheduleRow } from './count-rounds.util';
import { SaveCountRoundsDto } from './dto/count-rounds.dto';
import { CreateStockCountDto } from './dto/create-stock-count.dto';
import { RejectStockCountDto } from './dto/reject-stock-count.dto';
import { buildStockCountExportColumns } from './stock-count-export.columns';
import { StockCount } from './schemas/stock-count.schema';
import { StockCountsService } from './stock-counts.service';

/** `findAll()` return types drop `_id` from their declared signature even though `.lean()`
 * results always carry it -- see the same pattern in reports.service.ts. */
type WithId<T> = T & { _id: Types.ObjectId };

type VisibleStockCount = Omit<StockCount, 'items'> & {
  items: Array<
    Omit<StockCount['items'][number], 'expectedQuantity' | 'difference'> & {
      expectedQuantity: number | null;
      difference: number | null;
    }
  >;
};

/**
 * Whoever counts must not see what the system expects, or they will copy it instead of counting.
 * Only people who approve counts get those numbers.
 */
function hideExpected(count: StockCount, user: RequestUser): VisibleStockCount {
  if (user.permissions.includes(PERMISSION_CODES.STOCK_COUNT_APPROVE)) {
    return count;
  }
  return {
    ...count,
    items: count.items.map((item) => ({
      ...item,
      expectedQuantity: null,
      difference: null,
    })),
  };
}

@Controller('stock-counts')
export class StockCountsController {
  constructor(
    private readonly stockCountsService: StockCountsService,
    private readonly countRoundsService: CountRoundsService,
    private readonly ingredientsService: IngredientsService,
    private readonly zonesService: ZonesService,
    private readonly exportService: ExportService,
  ) {}

  @RequirePermission(PERMISSION_CODES.STOCK_COUNT_READ)
  @Get()
  async findAll(
    @CurrentUser() user: RequestUser,
  ): Promise<VisibleStockCount[]> {
    const counts = await this.stockCountsService.findAll({
      zoneIds: user.isSuperScope ? undefined : user.zoneIds,
    });
    return counts.map((count) => hideExpected(count, user));
  }

  @RequirePermission(PERMISSION_CODES.STOCK_COUNT_EXPORT)
  @Get('export')
  async export(
    @Query('format') format: ExportFormat,
    @CurrentUser() user: RequestUser,
  ): Promise<StreamableFile> {
    const [rows, zones, ingredients] = await Promise.all([
      this.stockCountsService.findAll({
        zoneIds: user.isSuperScope ? undefined : user.zoneIds,
        limit: 100000,
      }),
      this.zonesService.findAll(),
      this.ingredientsService.findAll(),
    ]);
    const zoneMap = new Map(
      (zones as Array<WithId<Zone>>).map((z) => [z._id.toString(), z.name]),
    );
    const ingredientMap = new Map(
      (ingredients as Array<WithId<Ingredient>>).map((i) => [
        i._id.toString(),
        i.name,
      ]),
    );
    const buffer = await this.exportService.toFile(
      format,
      rows as Array<StockCount & { createdAt: Date }>,
      buildStockCountExportColumns(zoneMap, ingredientMap),
      {
        title: 'การตรวจนับสต๊อก',
        generatedAt: new Date(),
        generatedBy: user.username,
      },
    );
    return this.exportService.streamableFile(buffer, 'stock-counts', format);
  }

  /** Declared before ':id'. The list to count, without quantities. */
  @RequirePermission(PERMISSION_CODES.STOCK_COUNT_CREATE)
  @ZoneScope({ source: 'query', field: 'zoneId' })
  @Get('sheet')
  getSheet(
    @Query('zoneId') zoneId: string,
    @Query('recountOf') recountOf?: string,
    @Query('roundId') roundId?: string,
  ): Promise<{ ingredientIds: string[] }> {
    return this.stockCountsService.getSheet(zoneId, recountOf, roundId);
  }

  /** Declared before ':id'. The rounds, and when each of the caller's zones is due. */
  @RequirePermission(PERMISSION_CODES.STOCK_COUNT_READ)
  @Get('rounds')
  async getRounds(@CurrentUser() user: RequestUser): Promise<{
    rounds: CountRound[];
    schedule: CountScheduleRow[];
  }> {
    const [rounds, schedule] = await Promise.all([
      this.countRoundsService.getRounds(),
      this.countRoundsService.getSchedule(
        user.isSuperScope ? undefined : user.zoneIds,
      ),
    ]);
    return { rounds, schedule };
  }

  /** One setting for the whole restaurant, like the other stock settings. */
  @RequirePermission(PERMISSION_CODES.INGREDIENTS_UPDATE)
  @Put('rounds')
  saveRounds(
    @Body() dto: SaveCountRoundsDto,
    @CurrentUser() user: RequestUser,
  ): Promise<CountRound[]> {
    return this.countRoundsService.saveRounds(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.STOCK_COUNT_READ)
  @ZoneScope({
    source: 'entity',
    field: 'zoneId',
    lookupService: StockCountsService,
  })
  @Get(':id')
  async findById(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<VisibleStockCount> {
    return hideExpected(await this.stockCountsService.findById(id), user);
  }

  @RequirePermission(PERMISSION_CODES.STOCK_COUNT_CREATE)
  @ZoneScope({ source: 'body', field: 'zoneId' })
  @Post()
  async create(
    @Body() dto: CreateStockCountDto,
    @CurrentUser() user: RequestUser,
  ): Promise<VisibleStockCount> {
    return hideExpected(
      await this.stockCountsService.create(dto, user.id),
      user,
    );
  }

  @RequirePermission(PERMISSION_CODES.STOCK_COUNT_APPROVE)
  @ZoneScope({
    source: 'entity',
    field: 'zoneId',
    lookupService: StockCountsService,
  })
  @Patch(':id/approve')
  approve(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<StockCount> {
    return this.stockCountsService.approve(id, user.id);
  }

  /** Same people who may approve may turn it down or send it back to be counted again. */
  @RequirePermission(PERMISSION_CODES.STOCK_COUNT_APPROVE)
  @ZoneScope({
    source: 'entity',
    field: 'zoneId',
    lookupService: StockCountsService,
  })
  @Patch(':id/reject')
  reject(
    @Param('id') id: string,
    @Body() dto: RejectStockCountDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StockCount> {
    return this.stockCountsService.reject(id, dto, user.id);
  }
}
