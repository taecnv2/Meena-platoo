import { round2 } from '../common/utils/number.util';
import { isDuplicateKeyError } from '../common/utils/mongo-error.util';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PERMISSION_CODES } from '../common/constants/permissions';
import type { RequestUser } from '../common/types/authenticated-request';
import {
  addDays,
  businessDate,
  isCalendarDate,
} from '../common/utils/business-date.util';
import { lastSalesDayCounted } from '../common/utils/count-coverage.util';
import { joinNames } from '../common/utils/name-list.util';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import { InventoryService } from '../inventory/inventory.service';
import { ExpiredStockException } from '../inventory/stock-lots.service';
import { NotificationsService } from '../notifications/notifications.service';
import { nameKey } from '../recipes/name-key.util';
import { costLines, type CostContext } from '../recipes/recipe-cost.util';
import { RecipesService, type RecipeView } from '../recipes/recipes.service';
import {
  StockCount,
  StockCountDocument,
} from '../stock-counts/schemas/stock-count.schema';
import {
  StockMovement,
  StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import type { Zone, ZoneType } from '../zones/schemas/zone.schema';
import { ZonesService } from '../zones/zones.service';
import type { SalesChoiceDto, SalesDto, SalesLineDto } from './dto/sales.dto';
import {
  mergeLines,
  placeKey,
  planDeductions,
  type CountCoverage,
  type Deduction,
  type PlannedLine,
  type PlannedUsage,
} from './sales-plan.util';
import { SalesDay, SalesDayDocument } from './schemas/sales-day.schema';
import { SalesItem, SalesItemDocument } from './schemas/sales-item.schema';

/** Older days are usually a typing mistake, and the stock has been counted since. */
const MAX_AGE_DAYS = 60;
/** Counts older than this can't cover a day that may still be entered. */
const COUNT_LOOKBACK_DAYS = MAX_AGE_DAYS + 2;

type WithId<T> = T & { _id: Types.ObjectId };

export interface SalesPreview {
  date: string;
  /** Set when this day is already recorded: it can't be entered again until cancelled. */
  existingId: string | null;
  lines: PlannedLine[];
  deductions: Deduction[];
  totalAmount: number;
  totalCost: number;
  unresolved: number;
}

export interface SalesDaySummary {
  _id: string;
  date: string;
  source: 'FILE' | 'MANUAL';
  fileName: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  lineCount: number;
  totalAmount: number;
  totalCost: number;
  shortageCount: number;
  recordedBy: string;
  createdAt: Date;
  cancelReason: string | null;
}

export interface SellableItem {
  name: string;
  price: number;
  kind: 'RECIPE' | 'INGREDIENT';
}

interface PlanContext {
  costs: CostContext;
  recipesById: Map<string, RecipeView>;
  recipesByKey: Map<string, RecipeView>;
  ingredientsByKey: Map<string, string>;
  itemsByKey: Map<string, WithId<SalesItem>>;
  kitchenId: string;
  frontId: string;
}

@Injectable()
export class SalesService {
  constructor(
    @InjectModel(SalesDay.name)
    private readonly salesDayModel: Model<SalesDayDocument>,
    @InjectModel(SalesItem.name)
    private readonly salesItemModel: Model<SalesItemDocument>,
    @InjectModel(StockCount.name)
    private readonly stockCountModel: Model<StockCountDocument>,
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    private readonly recipesService: RecipesService,
    private readonly zonesService: ZonesService,
    private readonly inventoryService: InventoryService,
    private readonly notificationsService: NotificationsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async findAll(
    dateFrom?: string,
    dateTo?: string,
  ): Promise<SalesDaySummary[]> {
    const days = await this.salesDayModel
      .find({
        ...((dateFrom || dateTo) && {
          date: {
            ...(dateFrom && { $gte: dateFrom }),
            ...(dateTo && { $lte: dateTo }),
          },
        }),
      })
      .sort({ date: -1, createdAt: -1 })
      .limit(120)
      .lean<Array<WithId<SalesDay> & { createdAt: Date }>>();
    return days.map((day) => ({
      _id: day._id.toString(),
      date: day.date,
      source: day.source,
      fileName: day.fileName,
      status: day.status,
      lineCount: day.lines.length,
      totalAmount: day.totalAmount,
      totalCost: round2(day.lines.reduce((sum, line) => sum + line.cost, 0)),
      shortageCount: day.shortages.length,
      recordedBy: day.recordedBy.toString(),
      createdAt: day.createdAt,
      cancelReason: day.cancelReason,
    }));
  }

  async findById(id: string): Promise<SalesDay> {
    const day = await this.salesDayModel.findById(id).lean();
    if (!day) {
      throw new NotFoundException('ไม่พบยอดขายของวันนี้');
    }
    return day;
  }

  /** What the manual entry screen lists: every dish, plus drinks and the like sold before. */
  async getSellable(): Promise<SellableItem[]> {
    const [{ recipes }, items, costs] = await Promise.all([
      this.recipesService.findAll(),
      this.salesItemModel.find({ kind: 'INGREDIENT' }).sort({ name: 1 }).lean(),
      this.recipesService.loadCostContext(),
    ]);
    return [
      ...recipes
        .filter((recipe) => recipe.status === 'ACTIVE')
        .map((recipe) => ({
          name: recipe.name,
          price: recipe.sellingPrice,
          kind: 'RECIPE' as const,
        })),
      ...items
        .filter((item) => costs.ingredients.has(String(item.ingredientId)))
        .map((item) => ({
          name: item.name,
          price: item.lastPrice,
          kind: 'INGREDIENT' as const,
        })),
    ];
  }

  /** Works out what would happen without changing anything. */
  async preview(dto: SalesDto, user: RequestUser): Promise<SalesPreview> {
    assertDate(dto.date);
    const context = await this.loadContext();
    const lines = mergeLines(dto.lines, nameKey).map((line) =>
      this.planLine(line, context),
    );
    this.assertZoneAccess(lines, user);
    const usages = lines.flatMap((line) => line.usages);
    const zoneIds = [...new Set(usages.map((usage) => usage.zoneId))];
    const [available, coverage, existing] = await Promise.all([
      this.getAvailable(zoneIds),
      this.getCoverage(dto.date, zoneIds),
      this.salesDayModel
        .findOne({ date: dto.date, status: 'ACTIVE' })
        .select('_id')
        .lean(),
    ]);
    return {
      date: dto.date,
      existingId: existing?._id.toString() ?? null,
      lines,
      deductions: planDeductions(lines, available, coverage),
      totalAmount: round2(lines.reduce((sum, line) => sum + line.amount, 0)),
      totalCost: round2(lines.reduce((sum, line) => sum + line.cost, 0)),
      unresolved: lines.filter((line) => line.kind === null).length,
    };
  }

  /** Records the day and takes what the recipes used out of stock, all or nothing. */
  async create(dto: SalesDto, user: RequestUser): Promise<SalesDay> {
    const plan = await this.preview(dto, user);
    if (plan.existingId) {
      throw new ConflictException(DUPLICATE_DAY);
    }
    if (plan.unresolved > 0) {
      throw new BadRequestException(
        `ยังมี ${plan.unresolved} รายการที่ไม่ได้เลือกสูตร`,
      );
    }
    if (plan.deductions.some((row) => row.coverage === 'COUNT_PENDING')) {
      throw new BadRequestException(PENDING_COUNT);
    }
    const costs = await this.recipesService.loadCostContext();
    const shortages = plan.deductions.filter((row) => row.shortage > 0);
    let saved: WithId<SalesDay>;
    try {
      saved = await this.inventoryService.withTransaction(async (session) => {
        const [day] = await this.salesDayModel.create(
          [
            {
              date: dto.date,
              source: dto.source,
              fileName: dto.fileName ?? null,
              lines: plan.lines.map((line) => ({
                ...line,
                // Checked above: nothing is left unresolved.
                kind: line.kind!,
              })),
              totalAmount: plan.totalAmount,
              shortages: shortages.map((row) => ({
                ingredientId: row.ingredientId,
                zoneId: row.zoneId,
                quantity: row.shortage,
                unit: row.unit,
              })),
              recordedBy: user.id,
            },
          ],
          { session },
        );
        for (const row of plan.deductions) {
          if (row.deduct <= 0) {
            continue;
          }
          await this.inventoryService.decrement(
            {
              ingredientId: row.ingredientId,
              zoneId: row.zoneId,
              quantity: row.deduct,
              unit: row.unit,
              movementType: 'AUTO_DEDUCTION',
              referenceType: 'SALES',
              referenceId: day._id.toString(),
              unitCost:
                costs.ingredients.get(row.ingredientId)?.defaultCost ?? 0,
              performedBy: user.id,
              reason: 'SALE',
              remark: `ยอดขายวันที่ ${dto.date}`,
            },
            session,
          );
        }
        await this.rememberItems(plan.lines, session);
        return day.toObject();
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictException(DUPLICATE_DAY);
      }
      if (
        error instanceof ConflictException &&
        !(error instanceof ExpiredStockException)
      ) {
        throw new ConflictException(
          'สต๊อกเพิ่งเปลี่ยนระหว่างบันทึก ยังไม่ได้ตัดสต๊อกรายการใดเลย กรุณาตรวจแล้วกดยืนยันอีกครั้ง',
        );
      }
      throw error;
    }
    await this.auditLogsService.log({
      userId: user.id,
      action: 'SALES_RECORDED',
      entity: 'SalesDay',
      entityId: saved._id.toString(),
      after: {
        date: saved.date,
        source: saved.source,
        lines: saved.lines.length,
        totalAmount: saved.totalAmount,
        shortages: saved.shortages.length,
      },
    });
    await this.notifyShortages(saved, shortages, costs);
    return saved;
  }

  /** Puts back what the day took, so a wrong file can be replaced by the right one. */
  async cancel(
    id: string,
    reason: string,
    user: RequestUser,
  ): Promise<SalesDay> {
    const day = await this.findById(id);
    if (day.status !== 'ACTIVE') {
      throw new BadRequestException('ยอดขายนี้ถูกยกเลิกไปแล้ว');
    }
    const movements = await this.movementModel
      .find({
        referenceId: new Types.ObjectId(id),
        movementType: 'AUTO_DEDUCTION',
      })
      .lean<Array<WithId<StockMovement> & { createdAt: Date }>>();
    const places = movements.map((row) => ({
      ingredientId: row.ingredientId.toString(),
      zoneId: row.zoneId.toString(),
    }));
    this.assertZoneAccess([{ usages: places }], user);
    const recordedAt = (day as SalesDay & { createdAt: Date }).createdAt;
    const coverage = await this.getCoverage(
      day.date,
      [...new Set(places.map((place) => place.zoneId))],
      // Only a count made after the deduction has already set the shelf right.
      recordedAt,
    );
    if (
      places.some((place) => coverage.get(placeKey(place)) === 'COUNT_PENDING')
    ) {
      throw new BadRequestException(PENDING_COUNT);
    }
    const costs = await this.recipesService.loadCostContext();
    await this.inventoryService.withTransaction(async (session) => {
      const claimed = await this.salesDayModel.updateOne(
        { _id: id, status: 'ACTIVE' },
        {
          $set: {
            status: 'CANCELLED',
            cancelledBy: new Types.ObjectId(user.id),
            cancelledAt: new Date(),
            cancelReason: reason,
          },
        },
        { session },
      );
      if (claimed.modifiedCount !== 1) {
        throw new ConflictException('ยอดขายนี้ถูกยกเลิกไปแล้ว');
      }
      for (const row of movements) {
        const ingredientId = row.ingredientId.toString();
        const zoneId = row.zoneId.toString();
        if (coverage.has(placeKey({ ingredientId, zoneId }))) {
          continue;
        }
        const unit = baseUnitCode(costs, ingredientId);
        if (unit !== row.unit) {
          throw new BadRequestException(
            `"${costs.ingredients.get(ingredientId)?.name ?? '-'}" เปลี่ยนหน่วยหลักไปแล้ว ยกเลิกยอดขายวันนี้ไม่ได้ กรุณาปรับสต๊อกเอง`,
          );
        }
        await this.inventoryService.increment(
          {
            ingredientId,
            zoneId,
            quantity: row.quantity,
            unit: row.unit,
            movementType: 'AUTO_DEDUCTION_CANCEL',
            referenceType: 'SALES',
            referenceId: id,
            unitCost: row.unitCost,
            performedBy: user.id,
            remark: `ยกเลิกยอดขายวันที่ ${day.date}`,
            lots: row.lots,
          },
          session,
        );
      }
    });
    await this.auditLogsService.log({
      userId: user.id,
      action: 'SALES_CANCELLED',
      entity: 'SalesDay',
      entityId: id,
      before: { date: day.date, totalAmount: day.totalAmount },
      remark: reason,
    });
    return this.findById(id);
  }

  private async loadContext(): Promise<PlanContext> {
    const [{ recipes }, costs, items, zones] = await Promise.all([
      this.recipesService.findAll(),
      this.recipesService.loadCostContext(),
      this.salesItemModel.find().lean(),
      this.zonesService.findAll() as Promise<Array<WithId<Zone>>>,
    ]);
    const active = recipes.filter((recipe) => recipe.status === 'ACTIVE');
    return {
      costs,
      recipesById: new Map(active.map((recipe) => [recipe._id, recipe])),
      recipesByKey: new Map(
        active.map((recipe) => [nameKey(recipe.name), recipe]),
      ),
      ingredientsByKey: new Map(
        [...costs.ingredients].map(([id, row]) => [nameKey(row.name), id]),
      ),
      itemsByKey: new Map(items.map((item) => [item.nameKey, item])),
      kitchenId: pickZone(zones, ['KITCHEN', 'FRONT_OF_HOUSE']),
      frontId: pickZone(zones, ['FRONT_OF_HOUSE', 'KITCHEN']),
    };
  }

  private planLine(line: SalesLineDto, context: PlanContext): PlannedLine {
    const target = resolveTarget(line, context);
    const planned: PlannedLine = {
      name: line.name,
      kind: target?.kind ?? null,
      recipeId: target?.recipeId ?? null,
      ingredientId: target?.ingredientId ?? null,
      unitId: target?.unitId ?? null,
      zoneId: target?.zoneId ?? null,
      quantity: line.quantity,
      amount: round2(line.amount ?? 0),
      cost: 0,
      usages: [],
    };
    if (!target || target.kind === 'IGNORE') {
      return planned;
    }
    const recipe = target.recipeId
      ? context.recipesById.get(target.recipeId)
      : undefined;
    const zoneId = recipe
      ? (recipe.zoneId ?? context.kitchenId)
      : (target.zoneId ?? context.frontId);
    const parts = recipe
      ? recipe.lines
      : costLines(
          [
            {
              ingredientId: target.ingredientId!,
              quantity: 1,
              unitId:
                target.unitId ??
                context.costs.ingredients.get(target.ingredientId!)!.baseUnitId,
            },
          ],
          context.costs,
        );
    const broken = parts.find((part) => part.baseQuantity === null);
    if (broken) {
      const name =
        context.costs.ingredients.get(broken.ingredientId)?.name ?? 'วัตถุดิบ';
      throw new BadRequestException(
        `"${line.name}": หน่วยของ "${name}" แปลงไม่ได้แล้ว กรุณาแก้ก่อนบันทึกยอดขาย`,
      );
    }
    if (line.amount === undefined) {
      const price = recipe
        ? recipe.sellingPrice
        : (context.itemsByKey.get(nameKey(line.name))?.lastPrice ?? 0);
      planned.amount = round2(price * line.quantity);
    }
    planned.zoneId = zoneId;
    planned.cost = round2(
      parts.reduce((sum, part) => sum + part.cost, 0) * line.quantity,
    );
    planned.usages = parts.map((part) => ({
      ingredientId: part.ingredientId,
      zoneId,
      quantity: roundQuantity(part.baseQuantity! * line.quantity),
      unit: part.baseUnit!,
    }));
    return planned;
  }

  /** One request can touch several zones, so the check is here instead of a single @ZoneScope. */
  private assertZoneAccess(
    lines: Array<{ usages: Array<Pick<PlannedUsage, 'zoneId'>> }>,
    user: RequestUser,
  ): void {
    if (user.isSuperScope) {
      return;
    }
    const denied = lines.some((line) =>
      line.usages.some((usage) => !user.zoneIds.includes(usage.zoneId)),
    );
    if (denied) {
      throw new ForbiddenException(
        'ยอดขายนี้ตัดสต๊อกจากโซนที่คุณไม่มีสิทธิ์ กรุณาให้ผู้ดูแลโซนนั้นเป็นคนบันทึก',
      );
    }
  }

  private async getAvailable(zoneIds: string[]): Promise<Map<string, number>> {
    const perZone = await Promise.all(
      zoneIds.map(async (zoneId) => ({
        zoneId,
        usable: await this.inventoryService.getUsableQuantities(zoneId),
      })),
    );
    return new Map(
      perZone.flatMap(({ zoneId, usable }) =>
        [...usable].map(([ingredientId, quantity]): [string, number] => [
          placeKey({ ingredientId, zoneId }),
          quantity,
        ]),
      ),
    );
  }

  /**
   * Places whose stock was counted after the sales of `date`. The count saw the shelf without
   * those goods, so deducting them again would take them off twice.
   */
  private async getCoverage(
    date: string,
    zoneIds: string[],
    countedAfter?: Date,
  ): Promise<Map<string, CountCoverage>> {
    const counts = await this.stockCountModel
      .find({
        zoneId: { $in: zoneIds },
        status: { $in: ['APPROVED', 'PENDING_APPROVAL'] },
        createdAt: {
          $gt:
            countedAfter ??
            new Date(Date.now() - COUNT_LOOKBACK_DAYS * 24 * 60 * 60 * 1000),
        },
      })
      .select('zoneId status items.ingredientId createdAt')
      .lean<Array<StockCount & { createdAt: Date }>>();
    const coverage = new Map<string, CountCoverage>();
    for (const count of counts) {
      if (lastSalesDayCounted(count.createdAt) < date) {
        continue;
      }
      for (const item of count.items) {
        const key = placeKey({
          ingredientId: item.ingredientId.toString(),
          zoneId: count.zoneId.toString(),
        });
        if (count.status === 'PENDING_APPROVAL') {
          coverage.set(key, 'COUNT_PENDING');
        } else if (!coverage.has(key)) {
          coverage.set(key, 'COUNTED');
        }
      }
    }
    return coverage;
  }

  private async rememberItems(
    lines: PlannedLine[],
    session: Parameters<Parameters<InventoryService['withTransaction']>[0]>[0],
  ): Promise<void> {
    await this.salesItemModel.bulkWrite(
      lines.map((line) => ({
        updateOne: {
          filter: { nameKey: nameKey(line.name) },
          update: {
            $set: {
              name: line.name,
              kind: line.kind!,
              recipeId: toId(line.recipeId),
              ingredientId: toId(line.ingredientId),
              unitId: toId(line.unitId),
              zoneId: line.kind === 'INGREDIENT' ? toId(line.zoneId) : null,
              ...(line.amount > 0 && {
                lastPrice: round2(line.amount / line.quantity),
              }),
            },
          },
          upsert: true,
        },
      })),
      { session },
    );
  }

  private async notifyShortages(
    day: WithId<SalesDay>,
    shortages: Deduction[],
    costs: CostContext,
  ): Promise<void> {
    const byZone = new Map<string, string[]>();
    for (const row of shortages) {
      byZone.set(row.zoneId, [
        ...(byZone.get(row.zoneId) ?? []),
        costs.ingredients.get(row.ingredientId)?.name ?? '-',
      ]);
    }
    for (const [zoneId, names] of byZone) {
      await this.notificationsService.notifyByPermission({
        permissions: [PERMISSION_CODES.STOCK_COUNT_CREATE],
        zoneId,
        type: 'SALES_SHORTAGE',
        title: `ยอดขายใช้ของเกินสต๊อก ${names.length} รายการ`,
        message: `ควรนับของจริง: ${joinNames(names, 5)}`,
        entity: 'SalesDay',
        entityId: day._id.toString(),
      });
    }
  }
}

const DUPLICATE_DAY =
  'วันนี้บันทึกยอดขายไปแล้ว ถ้าต้องการแก้ให้ยกเลิกของเดิมก่อน';
const PENDING_COUNT =
  'มีผลตรวจนับของโซนนี้รออนุมัติอยู่ กรุณาอนุมัติหรือปฏิเสธก่อน เพื่อไม่ให้ตัดสต๊อกซ้ำ';

type Target = Pick<SalesChoiceDto, 'kind'> & {
  recipeId?: string;
  ingredientId?: string;
  unitId?: string;
  zoneId?: string;
};

/** The person's choice, else what was remembered, else a dish or item with the same name. */
function resolveTarget(
  line: SalesLineDto,
  context: PlanContext,
): Target | null {
  const key = nameKey(line.name);
  const saved = context.itemsByKey.get(key);
  const candidates: Array<Target | null> = [
    line.choice ?? null,
    saved
      ? {
          kind: saved.kind,
          recipeId: saved.recipeId?.toString(),
          ingredientId: saved.ingredientId?.toString(),
          unitId: saved.unitId?.toString(),
          zoneId: saved.zoneId?.toString(),
        }
      : null,
  ];
  for (const candidate of candidates) {
    if (candidate && isUsable(candidate, context)) {
      return candidate;
    }
  }
  const recipe = context.recipesByKey.get(key);
  if (recipe) {
    return { kind: 'RECIPE', recipeId: recipe._id };
  }
  const ingredientId = context.ingredientsByKey.get(key);
  return ingredientId ? { kind: 'INGREDIENT', ingredientId } : null;
}

/** A remembered dish may have been switched off since. */
function isUsable(target: Target, context: PlanContext): boolean {
  switch (target.kind) {
    case 'IGNORE':
      return true;
    case 'RECIPE':
      return context.recipesById.has(target.recipeId ?? '');
    case 'INGREDIENT':
      return context.costs.ingredients.has(target.ingredientId ?? '');
  }
}

function assertDate(date: string): void {
  if (!isCalendarDate(date)) {
    throw new BadRequestException('วันที่ขายไม่ถูกต้อง');
  }
  const today = businessDate();
  if (date > today) {
    throw new BadRequestException('วันที่ขายต้องไม่เกินวันนี้');
  }
  if (date < addDays(today, -MAX_AGE_DAYS)) {
    throw new BadRequestException(
      `บันทึกยอดขายย้อนหลังได้ไม่เกิน ${MAX_AGE_DAYS} วัน`,
    );
  }
}

function pickZone(zones: Array<WithId<Zone>>, types: ZoneType[]): string {
  const active = zones.filter((zone) => zone.status === 'ACTIVE');
  for (const type of types) {
    const zone = active.find((row) => row.type === type);
    if (zone) {
      return zone._id.toString();
    }
  }
  throw new BadRequestException(
    'ยังไม่มีโซนครัวหรือหน้าร้านที่เปิดใช้งาน กรุณาเพิ่มที่หน้า โซน',
  );
}

function baseUnitCode(costs: CostContext, ingredientId: string): string | null {
  const ingredient = costs.ingredients.get(ingredientId);
  return ingredient
    ? (costs.units.get(ingredient.baseUnitId.toString())?.code ?? null)
    : null;
}

function toId(id: string | null): Types.ObjectId | null {
  return id ? new Types.ObjectId(id) : null;
}
