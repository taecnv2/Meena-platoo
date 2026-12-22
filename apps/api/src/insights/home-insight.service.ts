import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { WAREHOUSE_ZONE_CODE } from '../common/constants/zones';
import type { RequestUser } from '../common/types/authenticated-request';
import {
  businessDate,
  startOfBusinessDate,
} from '../common/utils/business-date.util';
import { IngredientsService } from '../ingredients/ingredients.service';
import type { Ingredient } from '../ingredients/schemas/ingredient.schema';
import { zoneMinimumOf } from '../ingredients/zone-minimum.util';
import { InventoryService } from '../inventory/inventory.service';
import { StockExpiryService } from '../inventory/stock-expiry.service';
import { UsageForecastService } from '../inventory/usage-forecast.service';
import {
  Requisition,
  type RequisitionDocument,
  type RequisitionStatus,
} from '../requisitions/schemas/requisition.schema';
import { CountRoundsService } from '../stock-counts/count-rounds.service';
import {
  SupplierBillsService,
  type BillTotals,
} from '../supplier-bills/supplier-bills.service';
import type { Zone } from '../zones/schemas/zone.schema';
import { ZonesService } from '../zones/zones.service';
import { zoneNeed } from './zone-need.util';

type WithId<T> = T & { _id: Types.ObjectId };

const LIST_LIMIT = 10;

export interface HomeInsight {
  today: string;
  /** Handed over today, or approved and being prepared. */
  requisitions: Array<{
    id: string;
    code: string;
    status: RequisitionStatus;
    itemCount: number;
    zoneId: string;
  }>;
  /** Use-first and throw-away reminders in the caller's zones. */
  expiring: Array<{
    lotId: string;
    ingredientId: string;
    zoneId: string;
    quantity: number;
    daysLeft: number;
  }>;
  counts: Array<{
    zoneId: string;
    lastCountedOn: string | null;
    /** The approver asked for this zone to be counted again. */
    isRecount: boolean;
    /** The count to repeat. */
    countId: string | null;
    /** The round that is due; null for a recount. */
    roundId: string | null;
    roundName: string | null;
    /** 0 = due today; null when never counted, or for a recount. */
    overdueDays: number | null;
  }>;
  /** Unpaid bills, for whoever records payments; null for everyone else. */
  bills: { overdue: BillTotals; dueSoon: BillTotals } | null;
  /** Running out in a zone (the warehouse excepted: it is restocked by purchasing). */
  lowStock: Array<{
    ingredientId: string;
    zoneId: string;
    quantity: number;
    /** Usable in the warehouse. */
    warehouseQuantity: number;
    /** The zone's own minimum; 0 = not set. */
    minimumStock: number;
    daysLeft: number | null;
    suggestedQuantity: number | null;
  }>;
}

/** What the person holding the phone should do now. Only their own zones, by permission. */
@Injectable()
export class HomeInsightService {
  constructor(
    @InjectModel(Requisition.name)
    private readonly requisitionModel: Model<RequisitionDocument>,
    private readonly zonesService: ZonesService,
    private readonly ingredientsService: IngredientsService,
    private readonly usageForecastService: UsageForecastService,
    private readonly inventoryService: InventoryService,
    private readonly stockExpiryService: StockExpiryService,
    private readonly countRoundsService: CountRoundsService,
    private readonly supplierBillsService: SupplierBillsService,
  ) {}

  async get(user: RequestUser): Promise<HomeInsight> {
    const today = businessDate();
    const zones = (
      (await this.zonesService.findAll()) as Array<WithId<Zone>>
    ).filter((zone) => zone.status === 'ACTIVE');
    const own = zones.filter(
      (zone) => user.isSuperScope || user.zoneIds.includes(zone._id.toString()),
    );
    const can = (code: string) => user.permissions.includes(code);
    // The warehouse is restocked by purchasing, not by requisition.
    const supplied = own.filter((zone) => zone.code !== WAREHOUSE_ZONE_CODE);
    const warehouse = zones.find((zone) => zone.code === WAREHOUSE_ZONE_CODE);
    const [requisitions, expiring, counts, lowStock, bills] = await Promise.all(
      [
        can(PERMISSION_CODES.REQUISITION_READ)
          ? this.getRequisitions(idsOf(supplied), today)
          : [],
        can(PERMISSION_CODES.INVENTORY_READ)
          ? this.getExpiring(idsOf(own))
          : [],
        can(PERMISSION_CODES.STOCK_COUNT_CREATE)
          ? this.getCounts(idsOf(own), today)
          : [],
        // All-zone users have the restaurant-wide list on the overview instead.
        warehouse &&
        !user.isSuperScope &&
        can(PERMISSION_CODES.INVENTORY_READ) &&
        can(PERMISSION_CODES.REQUISITION_CREATE)
          ? this.getLowStock(idsOf(supplied), warehouse._id.toString(), today)
          : [],
        can(PERMISSION_CODES.PURCHASING_APPROVE)
          ? this.supplierBillsService.getSummary(today)
          : null,
      ],
    );
    return {
      today,
      requisitions,
      expiring,
      counts,
      lowStock,
      bills: bills && { overdue: bills.overdue, dueSoon: bills.dueSoon },
    };
  }

  private async getRequisitions(
    zoneIds: string[],
    today: string,
  ): Promise<HomeInsight['requisitions']> {
    const rows = await this.requisitionModel
      .find({
        toZoneId: { $in: zoneIds },
        $or: [
          { status: 'APPROVED' },
          {
            status: { $in: ['FULFILLED', 'PARTIALLY_FULFILLED'] },
            updatedAt: { $gte: startOfBusinessDate(today) },
          },
        ],
      })
      .sort({ updatedAt: -1 })
      .limit(LIST_LIMIT)
      .lean<Array<WithId<Requisition>>>();
    return rows
      .map((row) => ({
        id: row._id.toString(),
        code: row.code,
        status: row.status,
        itemCount: row.items.filter((item) =>
          row.status === 'APPROVED'
            ? item.approvedQuantity > 0
            : item.fulfilledQuantity > 0,
        ).length,
        zoneId: row.toZoneId.toString(),
      }))
      .sort(
        (a, b) =>
          Number(a.status === 'APPROVED') - Number(b.status === 'APPROVED'),
      );
  }

  private async getExpiring(
    zoneIds: string[],
  ): Promise<HomeInsight['expiring']> {
    const { lots } = await this.stockExpiryService.getOverview(zoneIds);
    return lots
      .filter((lot) => lot.status !== 'OK' && !lot.isWastePending)
      .slice(0, LIST_LIMIT)
      .map((lot) => ({
        lotId: lot.id,
        ingredientId: lot.ingredientId,
        zoneId: lot.zoneId,
        quantity: lot.quantity,
        daysLeft: lot.daysLeft,
      }));
  }

  /** Counts sent back first, then the rounds that are due. */
  private async getCounts(
    zoneIds: string[],
    today: string,
  ): Promise<HomeInsight['counts']> {
    const [recounts, schedule] = await Promise.all([
      this.countRoundsService.getPendingRecounts(zoneIds),
      this.countRoundsService.getSchedule(zoneIds, today),
    ]);
    return [
      ...recounts.map((row) => ({
        zoneId: row.zoneId,
        lastCountedOn: row.countedOn,
        isRecount: true,
        countId: row.countId,
        roundId: null,
        roundName: null,
        overdueDays: null,
      })),
      ...schedule
        .filter((row) => row.isDue)
        .map((row) => ({
          zoneId: row.zoneId,
          lastCountedOn: row.lastCountedOn,
          isRecount: false,
          countId: null,
          roundId: row.roundId,
          roundName: row.roundName,
          overdueDays: row.overdueDays,
        })),
    ];
  }

  /** Items these zones work with, plus those they have a minimum for. */
  private async getLowStock(
    zoneIds: string[],
    warehouseId: string,
    today: string,
  ): Promise<HomeInsight['lowStock']> {
    if (zoneIds.length === 0) {
      return [];
    }
    const [usage, patterns, ingredients, warehouse, ...zoneStocks] =
      await Promise.all([
        this.usageForecastService.getZoneUsage(zoneIds),
        this.usageForecastService.getPatterns(),
        this.ingredientsService.findAll() as Promise<Array<WithId<Ingredient>>>,
        this.inventoryService.getUsableQuantities(warehouseId),
        ...zoneIds.map((id) => this.inventoryService.getUsableQuantities(id)),
      ]);
    const usageByPlace = new Map(
      usage.map((row) => [`${row.ingredientId}|${row.zoneId}`, row.dailyUsage]),
    );
    const active = ingredients.filter((row) => row.status === 'ACTIVE');
    return zoneIds
      .flatMap((zoneId, index) =>
        active.flatMap((ingredient) => {
          const ingredientId = ingredient._id.toString();
          const dailyUsage = usageByPlace.get(`${ingredientId}|${zoneId}`);
          const minimumStock = zoneMinimumOf(ingredient, zoneId);
          if (dailyUsage === undefined && minimumStock <= 0) {
            return [];
          }
          const quantity = zoneStocks[index].get(ingredientId) ?? 0;
          const need = zoneNeed({
            usableQuantity: quantity,
            dailyUsage: dailyUsage ?? 0,
            pattern: patterns.get(ingredientId) ?? null,
            today,
            minimumStock,
          });
          return need
            ? [
                {
                  ingredientId,
                  zoneId,
                  quantity,
                  warehouseQuantity: warehouse.get(ingredientId) ?? 0,
                  minimumStock,
                  ...need,
                },
              ]
            : [];
        }),
      )
      .sort(
        (a, b) =>
          Number(a.quantity > 0) - Number(b.quantity > 0) ||
          (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) ||
          0,
      )
      .slice(0, LIST_LIMIT);
  }
}

function idsOf(zones: Array<{ _id: Types.ObjectId }>): string[] {
  return zones.map((zone) => zone._id.toString());
}
