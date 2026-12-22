import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { addDays, businessDate } from '../common/utils/business-date.util';
import {
  IngredientsService,
  type PurchasingChange,
} from '../ingredients/ingredients.service';
import type { Ingredient } from '../ingredients/schemas/ingredient.schema';
import {
  resolveConversionFactor,
  roundQuantity,
} from '../ingredients/unit-conversion.util';
import { StockLotsService } from '../inventory/stock-lots.service';
import { StockOverviewService } from '../inventory/stock-overview.service';
import { UsageForecastService } from '../inventory/usage-forecast.service';
import { usageByWeekday } from '../inventory/usage-forecast.util';
import {
  PurchaseOrder,
  type PurchaseOrderDocument,
} from '../purchasing/schemas/purchase-order.schema';
import { PurchasingService } from '../purchasing/purchasing.service';
import {
  StockMovement,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import {
  StockSettingsService,
  type StockSettingsValues,
} from '../stock-settings/stock-settings.service';
import type { Supplier } from '../suppliers/schemas/supplier.schema';
import { SuppliersService } from '../suppliers/suppliers.service';
import type { Unit } from '../units/schemas/unit.schema';
import { UnitsService } from '../units/units.service';
import type {
  CreateReorderDto,
  ReorderLineDto,
  UpdateProcurementSettingsDto,
} from './dto/procurement.dto';
import {
  summarizePrices,
  type Purchase,
  type SupplierPrice,
} from './price-comparison.util';
import { planReorder } from './reorder.util';

type WithId<T> = T & { _id: Types.ObjectId };

export const DEFAULT_REORDER_DAYS = 7;
const PRICE_WINDOW_DAYS = 180;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReorderRow {
  ingredientId: string;
  /** Usable stock in the whole restaurant, base unit. */
  onHand: number;
  /** On submitted purchase orders, not delivered yet; base unit. */
  incoming: number;
  averageDailyUsage: number;
  /** Expected use of each weekday, Monday first; null when it can't be told yet. */
  usageByWeekday: number[] | null;
  /** Expected use over the days the order has to cover. */
  expectedUsage: number;
  daysLeft: number | null;
  isUrgent: boolean;
  isCappedByShelfLife: boolean;
  unitId: string;
  /** 1 order unit = `factor` base units. */
  factor: number;
  /** In the order unit. */
  suggestedQuantity: number;
  /** Regular supplier, else the last one bought from; null when never bought. */
  supplierId: string | null;
  /** Latest price of each active supplier, per base unit, cheapest first. */
  prices: Array<{ supplierId: string; unitCost: number }>;
}

export interface ReorderSuggestions {
  days: number;
  /** Days of history behind the usage average. */
  usageDays: number;
  rows: ReorderRow[];
}

export interface PriceComparisonRow {
  ingredientId: string;
  averageDailyUsage: number;
  /** The supplier normally bought from. */
  supplierId: string | null;
  suppliers: SupplierPrice[];
}

@Injectable()
export class ProcurementService {
  constructor(
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    @InjectModel(PurchaseOrder.name)
    private readonly purchaseOrderModel: Model<PurchaseOrderDocument>,
    private readonly ingredientsService: IngredientsService,
    private readonly unitsService: UnitsService,
    private readonly suppliersService: SuppliersService,
    private readonly stockOverviewService: StockOverviewService,
    private readonly stockLotsService: StockLotsService,
    private readonly usageForecastService: UsageForecastService,
    private readonly stockSettingsService: StockSettingsService,
    private readonly purchasingService: PurchasingService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  /** What to buy so the whole restaurant lasts `days` more days after delivery. */
  async getReorderSuggestions(
    days = DEFAULT_REORDER_DAYS,
  ): Promise<ReorderSuggestions> {
    const [context, overview, expired, incoming, madeInHouse, patterns] =
      await Promise.all([
        this.loadContext(),
        this.stockOverviewService.getOverview(),
        this.stockLotsService.getExpired(),
        this.getIncoming(),
        this.movementModel.distinct('ingredientId', {
          movementType: 'PRODUCTION_IN',
        }),
        this.usageForecastService.getPatterns(),
      ]);
    const today = businessDate();
    const overviewById = new Map(
      overview.rows.map((row) => [row.ingredientId, row]),
    );
    const produced = new Set(madeInHouse.map((id) => id.toString()));
    const rows: ReorderRow[] = [];
    for (const ingredient of context.ingredients) {
      const id = ingredient._id.toString();
      const purchases = context.purchasesById.get(id) ?? [];
      const stock = overviewById.get(id);
      if (
        !stock ||
        ingredient.status !== 'ACTIVE' ||
        // Consigned goods are the owner's to restock; portions are cut in-house, not bought.
        ingredient.consignmentOwner ||
        (produced.has(id) && purchases.length === 0)
      ) {
        continue;
      }
      const orderUnit = this.resolveOrderUnit(ingredient, purchases, context);
      const onHand = Math.max(
        0,
        roundQuantity(stock.quantity - (expired.get(id) ?? 0)),
      );
      const onOrder = roundQuantity(incoming.get(id) ?? 0);
      const pattern = patterns.get(id) ?? null;
      const plan = planReorder({
        onHand,
        incoming: onOrder,
        dailyUsage: stock.averageDailyConsumption,
        pattern,
        today,
        minimumStock: ingredient.minimumStock,
        leadTimeDays: ingredient.leadTimeDays ?? 1,
        shelfLifeDays: ingredient.trackExpiry
          ? (ingredient.shelfLifeDays ?? null)
          : null,
        days,
        packFactor: orderUnit.factor,
      });
      if (plan.quantity <= 0) {
        continue;
      }
      rows.push({
        ingredientId: id,
        onHand,
        incoming: onOrder,
        averageDailyUsage: stock.averageDailyConsumption,
        usageByWeekday: usageByWeekday(stock.averageDailyConsumption, pattern),
        expectedUsage: plan.expectedUsage,
        daysLeft: plan.daysLeft,
        isUrgent: plan.isUrgent,
        isCappedByShelfLife: plan.isCappedByShelfLife,
        unitId: orderUnit.unitId,
        factor: orderUnit.factor,
        suggestedQuantity: plan.quantity,
        supplierId: this.usualSupplier(ingredient, purchases, context),
        prices: summarizePrices(purchases)
          .filter((price) => context.activeSupplierIds.has(price.supplierId))
          .map((price) => ({
            supplierId: price.supplierId,
            unitCost: price.lastCost,
          })),
      });
    }
    rows.sort(
      (a, b) =>
        Number(b.isUrgent) - Number(a.isUrgent) ||
        (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) ||
        0,
    );
    return { days, usageDays: overview.usageDays, rows };
  }

  /** One submitted purchase order per supplier; each still needs approval. */
  async createOrders(
    dto: CreateReorderDto,
    userId: string,
  ): Promise<PurchaseOrder[]> {
    const suppliers = (await this.suppliersService.findAll()) as Array<
      WithId<Supplier>
    >;
    const active = new Set(
      suppliers
        .filter((supplier) => supplier.status === 'ACTIVE')
        .map((supplier) => supplier._id.toString()),
    );
    const groups = new Map<string, ReorderLineDto[]>();
    for (const item of dto.items) {
      if (!active.has(item.supplierId)) {
        throw new BadRequestException(
          'มี Supplier ที่ปิดใช้งานหรือไม่มีในระบบ กรุณาเลือกใหม่',
        );
      }
      groups.set(item.supplierId, [
        ...(groups.get(item.supplierId) ?? []),
        item,
      ]);
    }
    // Check every line first, so a bad one doesn't leave only some of the orders created.
    await this.ingredientsService.resolveQuantities(
      dto.items.map(({ ingredientId, orderedQuantity, unitId }) => ({
        ingredientId,
        quantity: orderedQuantity,
        unitId,
      })),
    );
    const leadTimes = new Map(
      (
        (await this.ingredientsService.findAll()) as Array<WithId<Ingredient>>
      ).map((row) => [row._id.toString(), row.leadTimeDays ?? 1]),
    );
    const today = businessDate();
    const orders: PurchaseOrder[] = [];
    for (const [supplierId, items] of groups) {
      const created = (await this.purchasingService.create(
        {
          supplierId,
          // One truck: the order arrives when its slowest item does.
          expectedOn: addDays(
            today,
            Math.max(
              ...items.map((item) => leadTimes.get(item.ingredientId) ?? 1),
            ),
          ),
          items: items.map(
            ({ ingredientId, orderedQuantity, unitId, unitCost }) => ({
              ingredientId,
              orderedQuantity,
              unitId,
              unitCost,
            }),
          ),
        },
        userId,
      )) as WithId<PurchaseOrder>;
      orders.push(
        await this.purchasingService.submit(created._id.toString(), userId),
      );
    }
    return orders;
  }

  /** Every ingredient bought from a named supplier lately, with each supplier's price history. */
  async getPriceComparison(): Promise<PriceComparisonRow[]> {
    const [context, overview] = await Promise.all([
      this.loadContext(),
      this.stockOverviewService.getOverview(),
    ]);
    const usageById = new Map(
      overview.rows.map((row) => [
        row.ingredientId,
        row.averageDailyConsumption,
      ]),
    );
    return context.ingredients.flatMap((ingredient) => {
      const id = ingredient._id.toString();
      const purchases = context.purchasesById.get(id) ?? [];
      if (purchases.length === 0) {
        return [];
      }
      return [
        {
          ingredientId: id,
          averageDailyUsage: usageById.get(id) ?? 0,
          supplierId: this.usualSupplier(ingredient, purchases, context),
          suppliers: summarizePrices(purchases),
        },
      ];
    });
  }

  getSettings(): Promise<StockSettingsValues> {
    return this.stockSettingsService.get();
  }

  async updateSettings(
    dto: UpdateProcurementSettingsDto,
    userId: string,
  ): Promise<{ updated: number }> {
    const { items = [], ...global } = dto;
    if (items.some((item) => item.preferredSupplierId)) {
      const known = new Set(
        (
          (await this.suppliersService.findAll()) as Array<WithId<Supplier>>
        ).map((supplier) => supplier._id.toString()),
      );
      if (
        items.some(
          (item) =>
            item.preferredSupplierId && !known.has(item.preferredSupplierId),
        )
      ) {
        throw new BadRequestException('ไม่พบ Supplier ที่เลือก');
      }
    }
    let changes: PurchasingChange[] = [];
    if (items.length > 0) {
      changes = await this.ingredientsService.updatePurchasing(items);
      await this.stockLotsService.forget(
        changes
          .filter((change) => change.before.trackExpiry)
          .filter((change) => !change.after.trackExpiry)
          .map((change) => change.ingredientId),
      );
    }
    const values = Object.fromEntries(
      Object.entries(global).filter(([, value]) => value !== undefined),
    ) as Partial<StockSettingsValues>;
    if (Object.keys(values).length > 0) {
      const before = await this.stockSettingsService.get();
      const after = await this.stockSettingsService.update(values);
      await this.auditLogsService.log({
        userId,
        action: 'STOCK_SETTINGS_UPDATED',
        entity: 'StockSettings',
        entityId: null,
        before: { ...before },
        after: { ...after },
      });
    }
    await Promise.all(
      changes.map((change) =>
        this.auditLogsService.log({
          userId,
          action: 'INGREDIENT_UPDATED',
          entity: 'Ingredient',
          entityId: change.ingredientId,
          before: { ...change.before },
          after: { ...change.after },
        }),
      ),
    );
    return { updated: changes.length };
  }

  private async loadContext() {
    const since = new Date(Date.now() - PRICE_WINDOW_DAYS * DAY_MS);
    const [ingredients, units, suppliers, movements] = await Promise.all([
      this.ingredientsService.findAll() as Promise<Array<WithId<Ingredient>>>,
      this.unitsService.findAll() as Promise<Array<WithId<Unit>>>,
      this.suppliersService.findAll() as Promise<Array<WithId<Supplier>>>,
      this.movementModel
        .find({
          movementType: 'STOCK_IN',
          supplierId: { $ne: null },
          unitCost: { $gt: 0 },
          createdAt: { $gte: since },
        })
        .select('ingredientId supplierId unit unitCost inputUnit createdAt')
        .sort({ createdAt: 1 })
        .lean<Array<StockMovement & { createdAt: Date }>>(),
    ]);
    const unitById = new Map(units.map((unit) => [unit._id.toString(), unit]));
    const baseUnitCode = new Map(
      ingredients.map((ingredient) => [
        ingredient._id.toString(),
        unitById.get(ingredient.baseUnitId.toString())?.code,
      ]),
    );
    const supplierIds = new Set(suppliers.map((row) => row._id.toString()));
    const purchasesById = new Map<
      string,
      Array<Purchase & { inputUnit: string | null }>
    >();
    for (const movement of movements) {
      const id = movement.ingredientId.toString();
      const supplierId = movement.supplierId?.toString() ?? '';
      // Prices from before a base-unit change are per another unit and don't compare.
      if (
        movement.unit !== baseUnitCode.get(id) ||
        !supplierIds.has(supplierId)
      ) {
        continue;
      }
      const list = purchasesById.get(id) ?? [];
      list.push({
        supplierId,
        unitCost: movement.unitCost,
        at: movement.createdAt,
        inputUnit: movement.inputUnit,
      });
      purchasesById.set(id, list);
    }
    return {
      ingredients,
      units,
      unitById,
      purchasesById,
      activeSupplierIds: new Set(
        suppliers
          .filter((supplier) => supplier.status === 'ACTIVE')
          .map((supplier) => supplier._id.toString()),
      ),
    };
  }

  private usualSupplier(
    ingredient: Ingredient,
    purchases: Purchase[],
    context: { activeSupplierIds: Set<string> },
  ): string | null {
    const candidates = [
      ingredient.preferredSupplierId?.toString(),
      ...[...purchases].reverse().map((purchase) => purchase.supplierId),
    ];
    return (
      candidates.find((id) => id && context.activeSupplierIds.has(id)) ?? null
    );
  }

  /** Order in the unit it was last bought in (ลัง), else the base unit. */
  private resolveOrderUnit(
    ingredient: Ingredient,
    purchases: Array<{ inputUnit: string | null }>,
    context: {
      units: Array<WithId<Unit>>;
      unitById: Map<string, WithId<Unit>>;
    },
  ): { unitId: string; factor: number } {
    const base = { unitId: ingredient.baseUnitId.toString(), factor: 1 };
    const baseUnit = context.unitById.get(base.unitId);
    const code = purchases.at(-1)?.inputUnit;
    const unit = context.units.find((row) => row.code === code);
    if (!baseUnit || !unit || unit._id.equals(ingredient.baseUnitId)) {
      return base;
    }
    const factor = resolveConversionFactor(
      baseUnit,
      unit,
      ingredient.unitConversions ?? [],
    );
    // Smaller units (กรัม) would only make the numbers long.
    return factor && factor >= 1
      ? { unitId: unit._id.toString(), factor }
      : base;
  }

  private async getIncoming(): Promise<Map<string, number>> {
    const orders = await this.purchaseOrderModel
      .find({ status: { $in: ['PENDING', 'APPROVED', 'PARTIALLY_RECEIVED'] } })
      .select('items')
      .lean();
    const incoming = new Map<string, number>();
    for (const item of orders.flatMap((order) => order.items)) {
      const id = item.ingredientId.toString();
      const left = Math.max(0, item.orderedQuantity - item.receivedQuantity);
      incoming.set(
        id,
        (incoming.get(id) ?? 0) + left * (item.conversionFactor ?? 1),
      );
    }
    return incoming;
  }
}
