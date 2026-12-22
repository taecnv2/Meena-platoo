import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { businessDate, businessHour } from '../common/utils/business-date.util';
import { joinNames } from '../common/utils/name-list.util';
import { DailyJobsService } from '../daily-jobs/daily-jobs.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import type { Ingredient } from '../ingredients/schemas/ingredient.schema';
import {
  StockExpiryService,
  type ExpiryLot,
} from '../inventory/stock-expiry.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProcurementService } from './procurement.service';

const SEND_FROM_HOUR = 7;
const CHECK_EVERY_MS = 15 * 60 * 1000;
const FIRST_CHECK_MS = 30 * 1000;
const NAMES_IN_MESSAGE = 4;

/**
 * Morning notifications about expiring goods and what to order, once per day from 07:00. There is no
 * external scheduler: whichever process is awake claims the day, so if the host was asleep at 07:00
 * they go out as soon as it wakes.
 */
@Injectable()
export class DailyDigestService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DailyDigestService.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly dailyJobsService: DailyJobsService,
    private readonly stockExpiryService: StockExpiryService,
    private readonly procurementService: ProcurementService,
    private readonly ingredientsService: IngredientsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.timers = [
      setTimeout(() => void this.run(), FIRST_CHECK_MS),
      setInterval(() => void this.run(), CHECK_EVERY_MS),
    ];
    this.timers.forEach((timer) => timer.unref());
  }

  onModuleDestroy(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
  }

  async run(now: Date = new Date()): Promise<void> {
    if (businessHour(now) < SEND_FROM_HOUR) {
      return;
    }
    try {
      if (!(await this.dailyJobsService.claim(`digest:${businessDate(now)}`))) {
        return;
      }
      const ingredients = (await this.ingredientsService.findAll()) as Array<
        Ingredient & { _id: Types.ObjectId }
      >;
      const names = new Map(
        ingredients.map((row) => [row._id.toString(), row.name]),
      );
      await this.notifyExpiry(names);
      await this.notifyReorder(names);
    } catch (error) {
      this.logger.error(
        'Failed to send the morning notifications',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private async notifyExpiry(names: Map<string, string>): Promise<void> {
    const { lots } = await this.stockExpiryService.getOverview();
    const byZone = new Map<string, ExpiryLot[]>();
    for (const lot of lots) {
      if (lot.status !== 'OK' && !lot.isWastePending) {
        byZone.set(lot.zoneId, [...(byZone.get(lot.zoneId) ?? []), lot]);
      }
    }
    for (const [zoneId, zoneLots] of byZone) {
      const expired = zoneLots.filter((lot) => lot.status === 'EXPIRED');
      const expiring = zoneLots.filter((lot) => lot.status === 'EXPIRING');
      await this.notificationsService.notifyByPermission({
        permissions: [
          PERMISSION_CODES.WASTE_CREATE,
          PERMISSION_CODES.WASTE_APPROVE,
        ],
        zoneId,
        type: 'STOCK_EXPIRING',
        title:
          expired.length > 0
            ? `มีของหมดอายุแล้ว ${expired.length} ล็อต`
            : `มีของใกล้หมดอายุ ${expiring.length} ล็อต`,
        message: [
          expired.length > 0 ? `หมดอายุแล้ว: ${list(expired, names)}` : null,
          expiring.length > 0 ? `ใกล้หมดอายุ: ${list(expiring, names)}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        entity: 'StockLot',
      });
    }
  }

  private async notifyReorder(names: Map<string, string>): Promise<void> {
    const { rows } = await this.procurementService.getReorderSuggestions();
    const urgent = rows.filter((row) => row.isUrgent);
    if (urgent.length === 0) {
      return;
    }
    await this.notificationsService.notifyByPermission({
      permissions: [PERMISSION_CODES.PURCHASING_CREATE],
      type: 'REORDER_DUE',
      title: `ควรสั่งซื้อ ${urgent.length} รายการ`,
      message: list(urgent, names),
      entity: 'Reorder',
    });
  }
}

function list(
  rows: Array<{ ingredientId: string }>,
  names: Map<string, string>,
): string {
  return joinNames(
    rows.map((row) => names.get(row.ingredientId) ?? ''),
    NAMES_IN_MESSAGE,
  );
}
