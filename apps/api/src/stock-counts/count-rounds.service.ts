import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  addDays,
  businessDate,
  startOfBusinessDate,
} from '../common/utils/business-date.util';
import { IngredientsService } from '../ingredients/ingredients.service';
import type { Ingredient } from '../ingredients/schemas/ingredient.schema';
import { InventoryService } from '../inventory/inventory.service';
import {
  StockMovement,
  type MovementType,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import { StockSettingsService } from '../stock-settings/stock-settings.service';
import type { Zone } from '../zones/schemas/zone.schema';
import { ZonesService } from '../zones/zones.service';
import {
  buildCountSchedule,
  DEFAULT_COUNT_ROUNDS,
  isRoundComplete,
  type CountRound,
  type CountScheduleRow,
} from './count-rounds.util';
import type { SaveCountRoundsDto } from './dto/count-rounds.dto';
import {
  StockCount,
  type StockCountDocument,
  type StockCountStatus,
} from './schemas/stock-count.schema';

type WithId<T> = T & { _id: Types.ObjectId };

const DEFAULT_TOP_COUNT = 15;
/** Which items matter most is judged on this many days. */
const VALUE_WINDOW_DAYS = 30;
/** An unanswered recount request older than this is forgotten. */
const RECOUNT_WINDOW_DAYS = 60;
/** Everything that takes goods out of a zone, so the warehouse has key items too. */
const OUTGOING: MovementType[] = [
  'STOCK_OUT',
  'AUTO_DEDUCTION',
  'PRODUCTION_OUT',
  'TRANSFER_OUT',
  'WASTE',
];
const COUNTED: StockCountStatus[] = [
  'PENDING_APPROVAL',
  'APPROVED',
  'RECOUNT_REQUESTED',
];

/** How a stock count is filed, so the schedule knows which rounds it finished. */
export type CountCoverage = Pick<
  StockCount,
  'roundId' | 'coversZone' | 'isComplete'
>;

export interface PendingRecount {
  countId: string;
  zoneId: string;
  countedOn: string;
}

/** What to count how often, and which zones are due. */
@Injectable()
export class CountRoundsService {
  constructor(
    @InjectModel(StockCount.name)
    private readonly stockCountModel: Model<StockCountDocument>,
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    private readonly stockSettingsService: StockSettingsService,
    private readonly inventoryService: InventoryService,
    private readonly ingredientsService: IngredientsService,
    private readonly zonesService: ZonesService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async getRounds(): Promise<CountRound[]> {
    return (
      (await this.stockSettingsService.getCountRounds()) ?? DEFAULT_COUNT_ROUNDS
    );
  }

  async saveRounds(
    dto: SaveCountRoundsDto,
    userId: string,
  ): Promise<CountRound[]> {
    const before = await this.getRounds();
    const known = new Set(before.map((round) => round.id));
    const rounds = dto.rounds.map((round): CountRound => {
      if (round.scope === 'CATEGORIES' && !round.categoryIds?.length) {
        throw new BadRequestException(
          `รอบ "${round.name}" ต้องเลือกหมวดหมู่อย่างน้อย 1 หมวด`,
        );
      }
      return {
        // Counts point at the id, so an edited round keeps its history.
        id:
          round.id && known.has(round.id)
            ? round.id
            : new Types.ObjectId().toString(),
        name: round.name,
        everyDays: round.everyDays,
        scope: round.scope,
        topCount:
          round.scope === 'HIGH_VALUE'
            ? (round.topCount ?? DEFAULT_TOP_COUNT)
            : 0,
        categoryIds:
          round.scope === 'CATEGORIES' ? [...new Set(round.categoryIds)] : [],
        zoneIds: [...new Set(round.zoneIds ?? [])],
      };
    });
    if (new Set(rounds.map((round) => round.id)).size !== rounds.length) {
      throw new BadRequestException('มีรอบตรวจนับซ้ำกัน');
    }
    await this.stockSettingsService.setCountRounds(rounds);
    await this.auditLogsService.log({
      userId,
      action: 'STOCK_SETTINGS_UPDATED',
      entity: 'StockSettings',
      before: { countRounds: before },
      after: { countRounds: rounds },
    });
    return rounds;
  }

  /** What one round covers in a zone. Ids only: the counter must not see quantities. */
  async getIngredientIds(zoneId: string, round: CountRound): Promise<string[]> {
    const balances = await this.inventoryService.findBalances({ zoneId });
    const ids = balances.map((row) => row.ingredientId.toString());
    if (round.scope === 'ALL' || ids.length === 0) {
      return ids;
    }
    const ingredients = new Map(
      (
        (await this.ingredientsService.findAll(ids)) as Array<
          WithId<Ingredient>
        >
      )
        .filter((row) => row.status === 'ACTIVE')
        .map((row) => [row._id.toString(), row]),
    );
    if (round.scope === 'CATEGORIES') {
      const wanted = new Set(round.categoryIds);
      return ids.filter((id) =>
        wanted.has(ingredients.get(id)?.categoryId.toString() ?? ''),
      );
    }
    const usedValue = await this.getOutgoingValue(zoneId);
    return balances
      .flatMap((row) => {
        const id = row.ingredientId.toString();
        const ingredient = ingredients.get(id);
        const used = usedValue.get(id) ?? 0;
        const onHand = row.quantity * (ingredient?.defaultCost ?? 0);
        return ingredient && (used > 0 || onHand > 0)
          ? [{ id, used, onHand }]
          : [];
      })
      .sort((a, b) => b.used - a.used || b.onHand - a.onHand)
      .slice(0, round.topCount)
      .map((row) => row.id);
  }

  async getSheet(zoneId: string, roundId: string): Promise<string[]> {
    const round = (await this.getRounds()).find((row) => row.id === roundId);
    if (!round) {
      throw new BadRequestException(
        'รอบตรวจนับนี้ถูกลบไปแล้ว กรุณาเลือกรอบใหม่',
      );
    }
    return this.getIngredientIds(zoneId, round);
  }

  async describeCount(input: {
    zoneId: string;
    roundId?: string;
    recountOf?: string;
    countedIds: string[];
  }): Promise<CountCoverage> {
    if (input.recountOf) {
      // A recount only repeats what differed; it stands in for the count it repeats.
      const previous = await this.stockCountModel
        .findOne({ _id: input.recountOf, zoneId: input.zoneId })
        .select('roundId coversZone isComplete')
        .lean();
      if (previous) {
        return {
          roundId: previous.roundId ?? null,
          coversZone: previous.coversZone ?? true,
          isComplete: previous.isComplete ?? true,
        };
      }
    }
    const rounds = await this.getRounds();
    const round = input.roundId
      ? rounds.find((row) => row.id === input.roundId)
      : DEFAULT_COUNT_ROUNDS[0];
    if (!round) {
      // Deleted while someone was counting: keep the count, but it finishes no round.
      return {
        roundId: new Types.ObjectId(input.roundId),
        coversZone: false,
        isComplete: false,
      };
    }
    return {
      roundId: input.roundId ? new Types.ObjectId(input.roundId) : null,
      coversZone: round.scope === 'ALL',
      isComplete: isRoundComplete(
        await this.getIngredientIds(input.zoneId, round),
        input.countedIds,
      ),
    };
  }

  /** Every round of every active zone (or only `zoneIds`), the longest overdue first. */
  async getSchedule(
    zoneIds?: string[],
    today = businessDate(),
  ): Promise<CountScheduleRow[]> {
    const zones = ((await this.zonesService.findAll()) as Array<WithId<Zone>>)
      .filter((zone) => zone.status === 'ACTIVE')
      .map((zone) => zone._id.toString())
      .filter((id) => !zoneIds || zoneIds.includes(id));
    if (zones.length === 0) {
      return [];
    }
    const [rounds, latest] = await Promise.all([
      this.getRounds(),
      this.stockCountModel.aggregate<{
        _id: {
          zoneId: Types.ObjectId;
          roundId: Types.ObjectId | null;
          coversZone: boolean;
        };
        at: Date;
      }>([
        {
          $match: {
            zoneId: { $in: zones.map((id) => new Types.ObjectId(id)) },
            status: { $in: COUNTED },
            isComplete: { $ne: false },
          },
        },
        {
          $group: {
            _id: {
              zoneId: '$zoneId',
              roundId: { $ifNull: ['$roundId', null] },
              // Counts from before rounds existed were whole-zone counts.
              coversZone: { $ifNull: ['$coversZone', true] },
            },
            at: { $max: '$createdAt' },
          },
        },
      ]),
    ]);
    const rows = buildCountSchedule(
      rounds,
      zones,
      latest.map((row) => ({
        zoneId: row._id.zoneId.toString(),
        roundId: row._id.roundId?.toString() ?? null,
        coversZone: row._id.coversZone,
        countedOn: businessDate(row.at),
      })),
      today,
    );
    // Nobody is sent to count a zone that holds nothing of the round.
    const roundById = new Map(rounds.map((round) => [round.id, round]));
    const hasItems = await Promise.all(
      rows.map(
        async (row) =>
          !row.isDue ||
          (await this.getIngredientIds(row.zoneId, roundById.get(row.roundId)!))
            .length > 0,
      ),
    );
    return rows.filter((_, index) => hasItems[index]);
  }

  /** Counts sent back that nobody has repeated yet. */
  async getPendingRecounts(zoneIds?: string[]): Promise<PendingRecount[]> {
    const since = startOfBusinessDate(
      addDays(businessDate(), -RECOUNT_WINDOW_DAYS),
    );
    const counts = await this.stockCountModel
      .find({
        createdAt: { $gte: since },
        ...(zoneIds && { zoneId: { $in: zoneIds } }),
      })
      .select('zoneId status createdAt recountOf roundId coversZone isComplete')
      .sort({ createdAt: 1 })
      .lean<Array<WithId<StockCount> & { createdAt: Date }>>();
    return counts.flatMap((count, index) => {
      if (count.status !== 'RECOUNT_REQUESTED') {
        return [];
      }
      const isRepeated = counts
        .slice(index + 1)
        .some(
          (later) =>
            later.recountOf?.toString() === count._id.toString() ||
            (later.isComplete !== false &&
              later.zoneId.toString() === count.zoneId.toString() &&
              ((later.coversZone ?? true) ||
                later.roundId?.toString() === count.roundId?.toString())),
        );
      return isRepeated
        ? []
        : [
            {
              countId: count._id.toString(),
              zoneId: count.zoneId.toString(),
              countedOn: businessDate(count.createdAt),
            },
          ];
    });
  }

  private async getOutgoingValue(zoneId: string): Promise<Map<string, number>> {
    const rows = await this.movementModel.aggregate<{
      _id: Types.ObjectId;
      value: number;
    }>([
      {
        $match: {
          zoneId: new Types.ObjectId(zoneId),
          createdAt: {
            $gte: startOfBusinessDate(
              addDays(businessDate(), -VALUE_WINDOW_DAYS),
            ),
          },
          movementType: { $in: OUTGOING },
        },
      },
      { $group: { _id: '$ingredientId', value: { $sum: '$totalCost' } } },
    ]);
    return new Map(rows.map((row) => [row._id.toString(), row.value]));
  }
}
