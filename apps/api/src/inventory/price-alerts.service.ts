import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { IngredientsService } from '../ingredients/ingredients.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  StockMovement,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import { StockSettingsService } from '../stock-settings/stock-settings.service';
import {
  baselinePrice,
  PRICE_BASELINE_COUNT,
  priceChangePercent,
} from './price-history.util';

export interface Receipt {
  movementId: string;
  ingredientId: string;
  supplierId: string | null;
  unit: string;
  unitCost: number;
}

const NAMED_IN_MESSAGE = 3;

/** Tells buyers when a delivery cost clearly more than the same supplier's last prices. */
@Injectable()
export class PriceAlertsService {
  private readonly logger = new Logger(PriceAlertsService.name);

  constructor(
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    private readonly ingredientsService: IngredientsService,
    private readonly stockSettingsService: StockSettingsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /** Best effort, after commit: an alert must never fail the receipt. */
  async check(receipts: Receipt[]): Promise<void> {
    try {
      const { priceAlertPercent } = await this.stockSettingsService.get();
      const raised: Array<{ ingredientId: string; text: string }> = [];
      for (const receipt of receipts) {
        if (!receipt.supplierId || receipt.unitCost <= 0) {
          continue;
        }
        const earlier = await this.movementModel
          .find({
            _id: { $lt: receipt.movementId },
            ingredientId: receipt.ingredientId,
            supplierId: receipt.supplierId,
            unit: receipt.unit,
            movementType: 'STOCK_IN',
            unitCost: { $gt: 0 },
          })
          .sort({ _id: -1 })
          .limit(PRICE_BASELINE_COUNT)
          .select('unitCost')
          .lean();
        const baseline = baselinePrice(earlier.map((row) => row.unitCost));
        const percent = priceChangePercent(receipt.unitCost, baseline);
        if (percent === null || percent < priceAlertPercent) {
          continue;
        }
        const ingredient = await this.ingredientsService.findById(
          receipt.ingredientId,
        );
        raised.push({
          ingredientId: receipt.ingredientId,
          text: `${ingredient.name} แพงขึ้น ${percent}% (฿${money(receipt.unitCost)} จากเฉลี่ย ฿${money(baseline ?? 0)})`,
        });
      }
      if (raised.length === 0) {
        return;
      }
      const rest = raised.length - NAMED_IN_MESSAGE;
      await this.notificationsService.notifyByPermission({
        permissions: [PERMISSION_CODES.PURCHASING_CREATE],
        type: 'PRICE_UP',
        title: 'ราคาซื้อแพงขึ้นผิดปกติ',
        message:
          raised
            .slice(0, NAMED_IN_MESSAGE)
            .map((item) => item.text)
            .join(' · ') + (rest > 0 ? ` และอีก ${rest} รายการ` : ''),
        entity: 'IngredientPrice',
        entityId: raised[0].ingredientId,
      });
    } catch (error) {
      this.logger.error(
        'Failed to check purchase prices',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}

function money(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
