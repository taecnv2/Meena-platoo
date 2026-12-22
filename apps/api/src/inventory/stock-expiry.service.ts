import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { businessDate, daysBetween } from '../common/utils/business-date.util';
import { IngredientsService } from '../ingredients/ingredients.service';
import type { Ingredient } from '../ingredients/schemas/ingredient.schema';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import { StockSettingsService } from '../stock-settings/stock-settings.service';
import { Waste, type WasteDocument } from '../waste/schemas/waste.schema';
import { atRiskQuantities } from './lot-allocation.util';
import { ZoneStock, type ZoneStockDocument } from './schemas/zone-stock.schema';
import { StockLotsService } from './stock-lots.service';
import { StockOverviewService } from './stock-overview.service';

export interface ExpiryLot {
  id: string;
  ingredientId: string;
  zoneId: string;
  supplierId: string | null;
  receivedOn: string;
  expiresOn: string;
  quantity: number;
  value: number;
  /** Negative once expired. */
  daysLeft: number;
  status: 'EXPIRED' | 'EXPIRING' | 'OK';
  /** Likely left over when it expires, at the current rate of use; null without usage history. */
  atRiskQuantity: number | null;
  atRiskValue: number | null;
  /** Already reported as waste and waiting for approval. */
  isWastePending: boolean;
}

export interface ExpiryOverview {
  today: string;
  warningDays: number;
  lots: ExpiryLot[];
  /** Stock of expiry-tracked ingredients that has no date yet. */
  undated: Array<{ ingredientId: string; zoneId: string; quantity: number }>;
}

@Injectable()
export class StockExpiryService {
  constructor(
    @InjectModel(ZoneStock.name)
    private readonly zoneStockModel: Model<ZoneStockDocument>,
    @InjectModel(Waste.name)
    private readonly wasteModel: Model<WasteDocument>,
    private readonly stockLotsService: StockLotsService,
    private readonly stockOverviewService: StockOverviewService,
    private readonly ingredientsService: IngredientsService,
    private readonly stockSettingsService: StockSettingsService,
  ) {}

  async getOverview(zoneIds?: string[]): Promise<ExpiryOverview> {
    const today = businessDate();
    const ingredients = (await this.ingredientsService.findAll()) as Array<
      Ingredient & { _id: Types.ObjectId }
    >;
    const tracked = ingredients.filter((ingredient) => ingredient.trackExpiry);
    const ids = tracked.map((ingredient) => ingredient._id.toString());
    const { expiryWarningDays } = await this.stockSettingsService.get();
    if (ids.length === 0) {
      return { today, warningDays: expiryWarningDays, lots: [], undated: [] };
    }
    const [lots, balances, overview, pendingWaste] = await Promise.all([
      this.stockLotsService.findAll({ ingredientIds: ids }),
      this.zoneStockModel
        .find({ ingredientId: { $in: ids }, quantity: { $gt: 0 } })
        .lean(),
      this.stockOverviewService.getOverview({ ingredientIds: ids }),
      this.wasteModel
        .find({ status: 'PENDING_APPROVAL', stockLotId: { $ne: null } })
        .select('stockLotId')
        .lean(),
    ]);
    const costById = new Map(
      tracked.map((row) => [row._id.toString(), row.defaultCost]),
    );
    const usageById = new Map(
      overview.rows.map((row) => [
        row.ingredientId,
        row.averageDailyConsumption,
      ]),
    );
    const reported = new Set(
      pendingWaste.map((row) => row.stockLotId?.toString()),
    );

    // Usage is restaurant-wide, so the risk is judged over every zone before narrowing the list.
    const fresh = new Map<
      string,
      Array<{ id: string; quantity: number; daysLeft: number }>
    >();
    const datedByPlace = new Map<string, number>();
    for (const lot of lots) {
      const ingredientId = lot.ingredientId.toString();
      const place = `${ingredientId}|${lot.zoneId.toString()}`;
      datedByPlace.set(place, (datedByPlace.get(place) ?? 0) + lot.quantity);
      const daysLeft = daysBetween(today, lot.expiresOn);
      if (daysLeft >= 0) {
        const list = fresh.get(ingredientId) ?? [];
        list.push({
          id: lot._id.toString(),
          quantity: lot.quantity,
          daysLeft,
        });
        fresh.set(ingredientId, list);
      }
    }
    const risk = new Map<string, number | null>();
    for (const [ingredientId, list] of fresh) {
      const usage = usageById.get(ingredientId) ?? 0;
      atRiskQuantities(list, usage).forEach((value, id) => risk.set(id, value));
    }

    const allowed = zoneIds ? new Set(zoneIds) : null;
    return {
      today,
      warningDays: expiryWarningDays,
      lots: lots
        .filter((lot) => !allowed || allowed.has(lot.zoneId.toString()))
        .map((lot) => {
          const id = lot._id.toString();
          const cost = costById.get(lot.ingredientId.toString()) ?? 0;
          const daysLeft = daysBetween(today, lot.expiresOn);
          const atRiskQuantity = risk.get(id) ?? null;
          return {
            id,
            ingredientId: lot.ingredientId.toString(),
            zoneId: lot.zoneId.toString(),
            supplierId: lot.supplierId?.toString() ?? null,
            receivedOn: lot.receivedOn,
            expiresOn: lot.expiresOn,
            quantity: lot.quantity,
            value: round2(lot.quantity * cost),
            daysLeft,
            status:
              daysLeft < 0
                ? 'EXPIRED'
                : daysLeft <= expiryWarningDays
                  ? 'EXPIRING'
                  : 'OK',
            atRiskQuantity,
            atRiskValue:
              atRiskQuantity === null ? null : round2(atRiskQuantity * cost),
            isWastePending: reported.has(id),
          };
        }),
      undated: balances
        .filter((row) => !allowed || allowed.has(row.zoneId.toString()))
        .map((row) => {
          const ingredientId = row.ingredientId.toString();
          const zoneId = row.zoneId.toString();
          return {
            ingredientId,
            zoneId,
            quantity: roundQuantity(
              row.quantity -
                (datedByPlace.get(`${ingredientId}|${zoneId}`) ?? 0),
            ),
          };
        })
        .filter((row) => row.quantity > 0),
    };
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
