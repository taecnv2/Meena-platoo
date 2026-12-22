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
import { InventoryService } from '../inventory/inventory.service';
import { StockExpiryService } from '../inventory/stock-expiry.service';
import {
  DAY_MS,
  usageSpanDays,
  USAGE_WINDOW_DAYS,
} from '../inventory/stock-overview.util';
import {
  Requisition,
  type RequisitionDocument,
  type RequisitionStatus,
} from '../requisitions/schemas/requisition.schema';
import { CountRoundsService } from '../stock-counts/count-rounds.service';
import {
  StockMovement,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import {
  SupplierBillsService,
  type BillTotals,
} from '../supplier-bills/supplier-bills.service';
import type { Unit } from '../units/schemas/unit.schema';
import { UnitsService } from '../units/units.service';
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
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    private readonly zonesService: ZonesService,
    private readonly ingredientsService: IngredientsService,
    private readonly unitsService: UnitsService,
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
          ? this.getLowStock(idsOf(supplied), warehouse._id.toString())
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

  private async getLowStock(
    zoneIds: string[],
    warehouseId: string,
  ): Promise<HomeInsight['lowStock']> {
    if (zoneIds.length === 0) {
      return [];
    }
    const now = new Date();
    const since = new Date(now.getTime() - USAGE_WINDOW_DAYS * DAY_MS);
    const [activity, first, ingredients, units, warehouse, ...zoneStocks] =
      await Promise.all([
        this.movementModel.aggregate<{
          _id: {
            ingredientId: Types.ObjectId;
            zoneId: Types.ObjectId;
            unit: string;
          };
          used: number;
        }>([
          {
            $match: {
              zoneId: { $in: zoneIds.map((id) => new Types.ObjectId(id)) },
              createdAt: { $gte: since },
              movementType: {
                $in: [
                  'STOCK_OUT',
                  'AUTO_DEDUCTION',
                  'PRODUCTION_OUT',
                  'AUTO_DEDUCTION_CANCEL',
                  // Not usage, but it shows that this zone works with the item.
                  'TRANSFER_IN',
                ],
              },
            },
          },
          {
            $group: {
              _id: {
                ingredientId: '$ingredientId',
                zoneId: '$zoneId',
                unit: '$unit',
              },
              used: {
                $sum: {
                  $switch: {
                    branches: [
                      {
                        case: { $eq: ['$movementType', 'TRANSFER_IN'] },
                        then: 0,
                      },
                      {
                        case: {
                          $eq: ['$movementType', 'AUTO_DEDUCTION_CANCEL'],
                        },
                        then: { $multiply: ['$quantity', -1] },
                      },
                    ],
                    default: '$quantity',
                  },
                },
              },
            },
          },
        ]),
        this.movementModel
          .findOne()
          .sort({ _id: 1 })
          .select('createdAt')
          .lean<{ createdAt: Date } | null>(),
        this.ingredientsService.findAll() as Promise<Array<WithId<Ingredient>>>,
        this.unitsService.findAll() as Promise<Array<WithId<Unit>>>,
        this.inventoryService.getUsableQuantities(warehouseId),
        ...zoneIds.map((id) => this.inventoryService.getUsableQuantities(id)),
      ]);
    const days = usageSpanDays(now, first?.createdAt ?? null);
    const unitCode = new Map(units.map((u) => [u._id.toString(), u.code]));
    const activeUnit = new Map(
      ingredients
        .filter((row) => row.status === 'ACTIVE')
        .map((row) => [
          row._id.toString(),
          unitCode.get(row.baseUnitId.toString()),
        ]),
    );
    const stockByZone = new Map(
      zoneIds.map((zoneId, index) => [zoneId, zoneStocks[index]]),
    );
    return activity
      .flatMap((row) => {
        const ingredientId = row._id.ingredientId.toString();
        const zoneId = row._id.zoneId.toString();
        if (activeUnit.get(ingredientId) !== row._id.unit) {
          return [];
        }
        const quantity = stockByZone.get(zoneId)?.get(ingredientId) ?? 0;
        const need = zoneNeed(quantity, row.used / days);
        return need
          ? [
              {
                ingredientId,
                zoneId,
                quantity,
                warehouseQuantity: warehouse.get(ingredientId) ?? 0,
                ...need,
              },
            ]
          : [];
      })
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
