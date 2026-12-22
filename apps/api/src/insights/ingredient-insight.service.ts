import { round2 } from '../common/utils/number.util';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PERMISSION_CODES } from '../common/constants/permissions';
import type { RequestUser } from '../common/types/authenticated-request';
import {
  businessDate,
  firstOfMonth,
  startOfBusinessDate,
} from '../common/utils/business-date.util';
import type { StockStatus } from '../common/utils/stock-status.util';
import { IngredientsService } from '../ingredients/ingredients.service';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import { StockLotsService } from '../inventory/stock-lots.service';
import { StockOverviewService } from '../inventory/stock-overview.service';
import { UsageForecastService } from '../inventory/usage-forecast.service';
import { usageByWeekday } from '../inventory/usage-forecast.util';
import type { SupplierPrice } from '../procurement/price-comparison.util';
import { ProcurementService } from '../procurement/procurement.service';
import { RecipesService } from '../recipes/recipes.service';
import {
  SalesDay,
  type SalesDayDocument,
} from '../sales/schemas/sales-day.schema';
import {
  StockMovement,
  type MovementType,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import { withBalances } from './balance-trail.util';

const MOVEMENT_LIMIT = 30;
const PURCHASE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface IngredientMovement {
  id: string;
  createdAt: Date;
  zoneId: string;
  movementType: MovementType;
  quantity: number;
  unit: string;
  reason: string | null;
  performedBy: string;
  /** Left in that zone afterwards, base unit. */
  balanceAfter: number;
}

export interface IngredientInsight {
  /** Zones the caller may see. `expiresOn` is the soonest date there. */
  zones: Array<{ zoneId: string; quantity: number; expiresOn: string | null }>;
  /** Over those zones. */
  quantity: number;
  value: number;
  isWholeRestaurant: boolean;
  /** Judged on the whole restaurant. */
  status: StockStatus;
  daysLeft: number | null;
  averageDailyUsage: number;
  /** Expected use of each weekday in the whole restaurant, Monday first; null when unknown. */
  usageByWeekday: number[] | null;
  /** Approved waste this month in those zones. */
  waste: { count: number; quantity: number; value: number };
  movements: IngredientMovement[];
  /** null without permission to see suppliers. */
  purchases: {
    usualSupplierId: string | null;
    days: number;
    suppliers: Array<SupplierPrice & { boughtQuantity: number }>;
  } | null;
  /** null without permission to see recipes. */
  menus: Array<{
    recipeId: string;
    name: string;
    status: 'ACTIVE' | 'INACTIVE';
    perServing: number | null;
    soldQuantity: number;
    usedQuantity: number;
  }> | null;
}

/** Everything about one ingredient on one page. Read only. */
@Injectable()
export class IngredientInsightService {
  constructor(
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    @InjectModel(SalesDay.name)
    private readonly salesDayModel: Model<SalesDayDocument>,
    private readonly ingredientsService: IngredientsService,
    private readonly stockOverviewService: StockOverviewService,
    private readonly stockLotsService: StockLotsService,
    private readonly usageForecastService: UsageForecastService,
    private readonly procurementService: ProcurementService,
    private readonly recipesService: RecipesService,
  ) {}

  async get(id: string, user: RequestUser): Promise<IngredientInsight> {
    const ingredient = await this.ingredientsService.findByIdWithUnit(id);
    const zoneIds = user.isSuperScope ? undefined : user.zoneIds;
    const can = (code: string) => user.permissions.includes(code);
    const unit = ingredient.baseUnitId.code;
    const [overview, lots, waste, movements, purchases, menus, patterns] =
      await Promise.all([
        this.stockOverviewService.getOverview({
          zoneIds,
          ingredientIds: [id],
        }),
        this.stockLotsService.findAll({ ingredientIds: [id], zoneIds }),
        this.getWaste(id, unit, zoneIds),
        this.movementModel
          .find({
            ingredientId: id,
            ...(zoneIds ? { zoneId: { $in: zoneIds } } : {}),
          })
          .sort({ createdAt: -1, _id: -1 })
          .limit(MOVEMENT_LIMIT)
          .lean<
            Array<StockMovement & { _id: Types.ObjectId; createdAt: Date }>
          >(),
        can(PERMISSION_CODES.SUPPLIERS_READ)
          ? this.getPurchases(id, unit)
          : null,
        can(PERMISSION_CODES.RECIPES_READ) ? this.getMenus(id, unit) : null,
        this.usageForecastService.getPatterns([id]),
      ]);
    const row = overview.rows.find((item) => item.ingredientId === id);
    const zones = row?.zones ?? [];
    return {
      zones: zones
        .map((zone) => ({
          ...zone,
          // findAll() sorts by date, so the first one is the soonest.
          expiresOn:
            lots.find((lot) => lot.zoneId.toString() === zone.zoneId)
              ?.expiresOn ?? null,
        }))
        .sort((a, b) => b.quantity - a.quantity),
      quantity: row?.quantity ?? 0,
      value: row?.value ?? 0,
      isWholeRestaurant: overview.isWholeRestaurant,
      status: row?.status ?? 'OUT_OF_STOCK',
      daysLeft: row?.daysLeft ?? null,
      averageDailyUsage: row?.averageDailyUsage ?? 0,
      usageByWeekday: usageByWeekday(
        row?.averageDailyConsumption ?? 0,
        patterns.get(id) ?? null,
      ),
      waste,
      movements: withBalances(
        movements.map((movement) => ({
          id: movement._id.toString(),
          createdAt: movement.createdAt,
          zoneId: movement.zoneId.toString(),
          movementType: movement.movementType,
          quantity: movement.quantity,
          unit: movement.unit,
          reason: movement.reason,
          performedBy: movement.performedBy.toString(),
        })),
        new Map(zones.map((zone) => [zone.zoneId, zone.quantity])),
      ),
      purchases,
      menus,
    };
  }

  private async getWaste(
    id: string,
    unit: string,
    zoneIds?: string[],
  ): Promise<IngredientInsight['waste']> {
    const rows = await this.movementModel
      .find({
        ingredientId: id,
        movementType: 'WASTE',
        createdAt: {
          $gte: startOfBusinessDate(firstOfMonth(businessDate())),
        },
        ...(zoneIds ? { zoneId: { $in: zoneIds } } : {}),
      })
      .select('quantity unit totalCost')
      .lean();
    return {
      count: rows.length,
      // Entries from before a base-unit change can't be added to today's unit.
      quantity: sumQuantity(rows.filter((row) => row.unit === unit)),
      value: round2(rows.reduce((sum, row) => sum + row.totalCost, 0)),
    };
  }

  private async getPurchases(
    id: string,
    unit: string,
  ): Promise<NonNullable<IngredientInsight['purchases']>> {
    const [comparison, bought] = await Promise.all([
      this.procurementService.getPriceComparison(),
      this.movementModel
        .find({
          ingredientId: id,
          movementType: 'STOCK_IN',
          supplierId: { $ne: null },
          unit,
          createdAt: { $gte: new Date(Date.now() - PURCHASE_DAYS * DAY_MS) },
        })
        .select('supplierId quantity')
        .lean(),
    ]);
    const row = comparison.find((item) => item.ingredientId === id);
    return {
      usualSupplierId: row?.supplierId ?? null,
      days: PURCHASE_DAYS,
      suppliers: (row?.suppliers ?? []).map((supplier) => ({
        ...supplier,
        boughtQuantity: sumQuantity(
          bought.filter(
            (item) => item.supplierId?.toString() === supplier.supplierId,
          ),
        ),
      })),
    };
  }

  private async getMenus(
    id: string,
    unit: string,
  ): Promise<NonNullable<IngredientInsight['menus']>> {
    const [{ recipes }, days] = await Promise.all([
      this.recipesService.findAll(),
      this.salesDayModel
        .find({
          status: 'ACTIVE',
          date: { $gte: firstOfMonth(businessDate()) },
        })
        .select('lines')
        .lean(),
    ]);
    const lines = days.flatMap((day) => day.lines);
    return recipes
      .filter((recipe) => recipe.lines.some((line) => line.ingredientId === id))
      .map((recipe) => {
        const sold = lines.filter(
          (line) => line.recipeId?.toString() === recipe._id,
        );
        return {
          recipeId: recipe._id,
          name: recipe.name,
          status: recipe.status,
          perServing:
            recipe.lines.find((line) => line.ingredientId === id)
              ?.baseQuantity ?? null,
          soldQuantity: sumQuantity(sold),
          usedQuantity: sumQuantity(
            sold
              .flatMap((line) => line.usages)
              .filter(
                (usage) =>
                  usage.ingredientId.toString() === id && usage.unit === unit,
              ),
          ),
        };
      })
      .sort((a, b) => b.usedQuantity - a.usedQuantity);
  }
}

function sumQuantity(rows: Array<{ quantity: number }>): number {
  return roundQuantity(rows.reduce((sum, row) => sum + row.quantity, 0));
}
