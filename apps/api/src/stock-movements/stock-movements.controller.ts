import { Controller, Get, Query, StreamableFile } from '@nestjs/common';
import type { Types } from 'mongoose';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { ZoneScope } from '../common/decorators/zone-scope.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PERMISSION_CODES } from '../common/constants/permissions';
import type { RequestUser } from '../common/types/authenticated-request';
import { ExportService, type ExportFormat } from '../export/export.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import { Ingredient } from '../ingredients/schemas/ingredient.schema';
import { UsersService } from '../users/users.service';
import { ZonesService } from '../zones/zones.service';
import { Zone } from '../zones/schemas/zone.schema';
import { buildStockMovementExportColumns } from './stock-movement-export.columns';
import {
  MovementReferencesService,
  type MovementDocument,
} from './movement-references.service';
import { StockMovementsService } from './stock-movements.service';
import {
  MOVEMENT_TYPES,
  MovementType,
  StockMovement,
} from './schemas/stock-movement.schema';

/** `findAll()` return types drop `_id` from their declared signature even though `.lean()`
 * results always carry it -- see the same pattern in reports.service.ts. */
type WithId<T> = T & { _id: Types.ObjectId };

@Controller('stock-movements')
export class StockMovementsController {
  constructor(
    private readonly stockMovementsService: StockMovementsService,
    private readonly movementReferencesService: MovementReferencesService,
    private readonly ingredientsService: IngredientsService,
    private readonly zonesService: ZonesService,
    private readonly usersService: UsersService,
    private readonly exportService: ExportService,
  ) {}

  @RequirePermission(PERMISSION_CODES.INVENTORY_READ)
  @ZoneScope({ source: 'query', field: 'zoneId', optional: true })
  @Get()
  async findAll(
    @CurrentUser() user: RequestUser,
    @Query('ingredientId') ingredientId?: string,
    @Query('zoneId') zoneId?: string,
    @Query('movementType') movementType?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('limit') limit?: string,
  ): Promise<Array<StockMovement & { document: MovementDocument | null }>> {
    const movements = await this.stockMovementsService.findAll({
      ingredientId,
      zoneId,
      zoneIds: user.isSuperScope ? undefined : user.zoneIds,
      movementType: resolveMovementType(movementType),
      dateFrom,
      dateTo,
      limit: resolveLimit(limit),
    });
    return this.movementReferencesService.attach(movements);
  }

  @RequirePermission(PERMISSION_CODES.INVENTORY_EXPORT)
  @ZoneScope({ source: 'query', field: 'zoneId', optional: true })
  @Get('export')
  async export(
    @Query('format') format: ExportFormat,
    @CurrentUser() user: RequestUser,
    @Query('ingredientId') ingredientId?: string,
    @Query('zoneId') zoneId?: string,
    @Query('movementType') movementType?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ): Promise<StreamableFile> {
    const [movements, ingredients, zones, userNames] = await Promise.all([
      this.stockMovementsService.findAll({
        ingredientId,
        zoneId,
        zoneIds: user.isSuperScope ? undefined : user.zoneIds,
        movementType: resolveMovementType(movementType),
        dateFrom,
        dateTo,
        // Same ceiling as the other exports: a file must hold everything the filter matches.
        limit: 100000,
      }),
      this.ingredientsService.findAll(),
      this.zonesService.findAll(),
      this.usersService.findNames(),
    ]);
    const rows = await this.movementReferencesService.attach(movements);
    const ingredientMap = new Map(
      (ingredients as Array<WithId<Ingredient>>).map((i) => [
        i._id.toString(),
        i.name,
      ]),
    );
    const zoneMap = new Map(
      (zones as Array<WithId<Zone>>).map((z) => [z._id.toString(), z.name]),
    );
    const columns = buildStockMovementExportColumns(
      ingredientMap,
      zoneMap,
      new Map(userNames.map((u) => [u._id, u.name])),
    );
    const buffer = await this.exportService.toFile(
      format,
      rows as Array<(typeof rows)[number] & { createdAt: Date }>,
      columns,
      {
        title: 'ประวัติการเคลื่อนไหวสต๊อก',
        generatedAt: new Date(),
        generatedBy: user.username,
        filters: buildFilterSummary(ingredientMap, zoneMap, {
          ingredientId,
          zoneId,
          movementType,
          dateFrom,
          dateTo,
        }),
      },
    );
    return this.exportService.streamableFile(buffer, 'stock-movements', format);
  }
}

const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 5000;

function resolveLimit(limit?: string): number {
  const value = Math.trunc(Number(limit));
  return value > 0 ? Math.min(value, MAX_LIMIT) : DEFAULT_LIMIT;
}

function resolveMovementType(movementType?: string): MovementType | undefined {
  return (MOVEMENT_TYPES as readonly string[]).includes(movementType ?? '')
    ? (movementType as MovementType)
    : undefined;
}

function buildFilterSummary(
  ingredientMap: Map<string, string>,
  zoneMap: Map<string, string>,
  filters: {
    ingredientId?: string;
    zoneId?: string;
    movementType?: string;
    dateFrom?: string;
    dateTo?: string;
  },
): Record<string, string> | undefined {
  const summary: Record<string, string> = {};
  if (filters.ingredientId) {
    summary['วัตถุดิบ'] =
      ingredientMap.get(filters.ingredientId) ?? filters.ingredientId;
  }
  if (filters.zoneId) {
    summary['Zone'] = zoneMap.get(filters.zoneId) ?? filters.zoneId;
  }
  if (filters.movementType) {
    summary['ประเภท'] = filters.movementType;
  }
  if (filters.dateFrom || filters.dateTo) {
    summary['ช่วงวันที่'] =
      `${filters.dateFrom ?? '...'} - ${filters.dateTo ?? '...'}`;
  }
  return Object.keys(summary).length > 0 ? summary : undefined;
}
