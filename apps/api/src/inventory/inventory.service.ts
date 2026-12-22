import { round2 } from '../common/utils/number.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, QueryFilter, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import { zoneMinimumOf } from '../ingredients/zone-minimum.util';
import {
  type MovementLot,
  type MovementType,
  type ReferenceType,
  StockMovement,
} from '../stock-movements/schemas/stock-movement.schema';
import { StockMovementsService } from '../stock-movements/stock-movements.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { resolveStockStatus } from '../common/utils/stock-status.util';
import { ZonesService } from '../zones/zones.service';
import { movingAverageCost } from './average-cost.util';
import { AdjustmentDto } from './dto/adjustment.dto';
import { BulkStockInDto, BulkStockOutDto } from './dto/bulk-stock.dto';
import { StockInDto } from './dto/stock-in.dto';
import { StockOutDto } from './dto/stock-out.dto';
import { PriceAlertsService, type Receipt } from './price-alerts.service';
import { ExpiredStockException, StockLotsService } from './stock-lots.service';
import { businessDate } from '../common/utils/business-date.util';
import { ZoneStock, ZoneStockDocument } from './schemas/zone-stock.schema';

export interface MovementInput {
  ingredientId: string;
  zoneId: string;
  quantity: number;
  unit: string;
  movementType: MovementType;
  referenceType: ReferenceType;
  referenceId: string | null;
  unitCost: number;
  performedBy: string;
  reason?: string | null;
  remark?: string | null;
  inputQuantity?: number | null;
  inputUnit?: string | null;
  weight?: number | null;
  supplierId?: string | null;
  invoiceNo?: string | null;
  /** Goods coming in: when they expire (see StockLotsService). */
  expiresOn?: string | null;
  /** Dates carried over from the zone the goods left. */
  lots?: MovementLot[];
  /** Waste: take this lot first. */
  preferredLotId?: string | null;
}

export interface BalanceFilter {
  zoneId?: string;
  ingredientId?: string;
  zoneIds?: string[];
}

/** Ingredient, then zone, then the net change in base units. */
type StockChanges = Map<string, Map<string, number>>;

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);
  /** Net base-unit change per ingredient and zone of each open transaction, to spot items running low. */
  private readonly pendingChanges = new WeakMap<ClientSession, StockChanges>();

  /** Purchases of each open transaction, to compare prices once it is committed. */
  private readonly pendingReceipts = new WeakMap<ClientSession, Receipt[]>();

  constructor(
    @InjectModel(ZoneStock.name)
    private readonly zoneStockModel: Model<ZoneStockDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly stockMovementsService: StockMovementsService,
    private readonly ingredientsService: IngredientsService,
    private readonly zonesService: ZonesService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
    private readonly stockLotsService: StockLotsService,
    private readonly priceAlertsService: PriceAlertsService,
  ) {}

  findBalances(filter: BalanceFilter): Promise<ZoneStock[]> {
    const query: QueryFilter<ZoneStockDocument> = {};
    if (filter.ingredientId) {
      query.ingredientId = filter.ingredientId;
    }
    if (filter.zoneId) {
      query.zoneId = filter.zoneId;
    } else if (filter.zoneIds) {
      query.zoneId = { $in: filter.zoneIds };
    }
    return this.zoneStockModel.find(query).lean();
  }

  /** What may really be used or handed over from a zone: on hand minus expired goods. */
  async getUsableQuantities(zoneId: string): Promise<Map<string, number>> {
    const [balances, expired] = await Promise.all([
      this.findBalances({ zoneId }),
      this.stockLotsService.getExpired(zoneId),
    ]);
    return new Map(
      balances.map((balance) => {
        const id = balance.ingredientId.toString();
        return [
          id,
          Math.max(0, roundQuantity(balance.quantity - (expired.get(id) ?? 0))),
        ];
      }),
    );
  }

  /** Used by StockCountsService to snapshot "expected" quantities when a count is created. */
  async getQuantities(
    zoneId: string,
    ingredientIds: string[],
  ): Promise<Map<string, number>> {
    const balances = await this.zoneStockModel
      .find({ zoneId, ingredientId: { $in: ingredientIds } })
      .lean();
    return new Map(
      balances.map((balance) => [
        balance.ingredientId.toString(),
        balance.quantity,
      ]),
    );
  }

  async stockIn(dto: StockInDto, userId: string): Promise<StockMovement> {
    const [movement] = await this.stockInBulk(
      {
        zoneId: dto.zoneId,
        supplierId: dto.supplierId,
        invoiceNo: dto.invoiceNo,
        items: [
          {
            ingredientId: dto.ingredientId,
            quantity: dto.quantity,
            unitId: dto.unitId,
            unitCost: dto.unitCost,
            weight: dto.weight,
            remark: dto.remark,
            expiresOn: dto.expiresOn,
          },
        ],
      },
      userId,
    );
    return movement;
  }

  /** Receives a whole delivery in one transaction and re-averages each ingredient's cost. */
  async stockInBulk(
    dto: BulkStockInDto,
    userId: string,
  ): Promise<StockMovement[]> {
    await this.zonesService.assertCanReceive(dto.zoneId);
    assertNotExpired(dto.items);
    const resolvedItems = await this.ingredientsService.resolveQuantities(
      dto.items,
    );
    const lines = dto.items.map((item, index) => ({
      item,
      resolved: resolvedItems[index],
    }));
    return this.withTransaction(async (session) => {
      const movements: StockMovement[] = [];
      for (const { item, resolved } of lines) {
        movements.push(
          await this.receive(
            {
              ingredientId: item.ingredientId,
              zoneId: dto.zoneId,
              quantity: resolved.baseQuantity,
              unit: resolved.baseUnit,
              movementType: 'STOCK_IN',
              referenceType: 'STOCK_IN',
              referenceId: null,
              unitCost:
                item.unitCost !== undefined
                  ? item.unitCost / resolved.factor
                  : resolved.ingredient.defaultCost,
              performedBy: userId,
              remark: item.remark ?? null,
              inputQuantity: resolved.inputQuantity,
              inputUnit: resolved.inputUnit,
              weight: item.weight ?? null,
              supplierId: dto.supplierId ?? null,
              invoiceNo: dto.invoiceNo?.trim() || null,
              expiresOn: item.expiresOn ?? null,
            },
            session,
          ),
        );
      }
      return movements;
    });
  }

  async stockOut(dto: StockOutDto, userId: string): Promise<StockMovement> {
    const { ingredientId, quantity, unitId, weight, remark } = dto;
    const [movement] = await this.stockOutBulk(
      {
        zoneId: dto.zoneId,
        reason: dto.reason,
        items: [{ ingredientId, quantity, unitId, weight, remark }],
      },
      userId,
    );
    return movement;
  }

  /** Issues many items in one transaction: if any line is short, nothing is deducted. */
  async stockOutBulk(
    dto: BulkStockOutDto,
    userId: string,
  ): Promise<StockMovement[]> {
    const resolvedItems = await this.ingredientsService.resolveQuantities(
      dto.items,
    );
    const lines = dto.items.map((item, index) => ({
      item,
      resolved: resolvedItems[index],
    }));
    return this.withTransaction(async (session) => {
      const movements: StockMovement[] = [];
      for (const { item, resolved } of lines) {
        try {
          movements.push(
            await this.decrement(
              {
                ingredientId: item.ingredientId,
                zoneId: dto.zoneId,
                quantity: resolved.baseQuantity,
                unit: resolved.baseUnit,
                movementType: 'STOCK_OUT',
                referenceType: 'STOCK_OUT',
                referenceId: null,
                unitCost: resolved.ingredient.defaultCost,
                performedBy: userId,
                reason: dto.reason ?? 'KITCHEN_USE',
                remark: item.remark ?? null,
                inputQuantity: resolved.inputQuantity,
                inputUnit: resolved.inputUnit,
                weight: item.weight ?? null,
              },
              session,
            ),
          );
        } catch (error) {
          if (
            error instanceof ConflictException &&
            !(error instanceof ExpiredStockException) &&
            lines.length > 1
          ) {
            throw new ConflictException(
              `สต๊อก "${resolved.ingredient.name}" ไม่เพียงพอ ยังไม่ได้ตัดสต๊อกรายการใดเลย`,
            );
          }
          throw error;
        }
      }
      return movements;
    });
  }

  async adjust(dto: AdjustmentDto, userId: string): Promise<StockMovement> {
    if (dto.quantityDelta === 0) {
      throw new BadRequestException('จำนวนที่ปรับต้องไม่เป็นศูนย์');
    }
    const resolved = await this.ingredientsService.resolveQuantity(
      dto.ingredientId,
      Math.abs(dto.quantityDelta),
      dto.unitId,
    );
    const base = {
      ingredientId: dto.ingredientId,
      zoneId: dto.zoneId,
      unit: resolved.baseUnit,
      unitCost: resolved.ingredient.defaultCost,
      performedBy: userId,
      reason: dto.reason,
      remark: dto.remark ?? null,
      referenceType: 'ADJUSTMENT' as ReferenceType,
      referenceId: null,
      quantity: resolved.baseQuantity,
      inputQuantity: resolved.inputQuantity,
      inputUnit: resolved.inputUnit,
    };
    const { movement, quantityAfter } = await this.withTransaction(
      async (session) => {
        const recorded = await (dto.quantityDelta > 0
          ? this.increment({ ...base, movementType: 'ADJUSTMENT_IN' }, session)
          : this.decrement(
              { ...base, movementType: 'ADJUSTMENT_OUT' },
              session,
            ));
        const balance = await this.zoneStockModel
          .findOne({ ingredientId: dto.ingredientId, zoneId: dto.zoneId })
          .session(session)
          .lean();
        return {
          movement: recorded,
          quantityAfter: roundQuantity(balance?.quantity ?? 0),
        };
      },
    );
    const delta = Math.sign(dto.quantityDelta) * resolved.baseQuantity;
    await this.auditLogsService.log({
      userId,
      action: 'STOCK_ADJUSTED',
      entity: 'ZoneStock',
      entityId: dto.ingredientId,
      before: {
        zoneId: dto.zoneId,
        quantity: roundQuantity(quantityAfter - delta),
        unit: resolved.baseUnit,
      },
      after: {
        zoneId: dto.zoneId,
        quantity: quantityAfter,
        unit: resolved.baseUnit,
        reason: dto.reason,
      },
    });
    return movement;
  }

  /**
   * Sets a zone's quantity to an absolute target (opening balance from an import) by posting
   * the difference as an ADJUSTMENT_IN/OUT. Returns null when the zone already holds `target`.
   */
  async setBalance(
    input: {
      ingredientId: string;
      zoneId: string;
      target: number;
      unit: string;
      unitCost: number;
      performedBy: string;
      reason: string;
      referenceType: ReferenceType;
    },
    session: ClientSession,
  ): Promise<StockMovement | null> {
    const current = await this.zoneStockModel
      .findOne({ ingredientId: input.ingredientId, zoneId: input.zoneId })
      .session(session)
      .lean();
    const delta = roundQuantity(input.target - (current?.quantity ?? 0));
    if (delta === 0) {
      return null;
    }
    const movement: MovementInput = {
      ingredientId: input.ingredientId,
      zoneId: input.zoneId,
      quantity: Math.abs(delta),
      unit: input.unit,
      movementType: delta > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
      referenceType: input.referenceType,
      referenceId: null,
      unitCost: input.unitCost,
      performedBy: input.performedBy,
      reason: input.reason,
    };
    return delta > 0
      ? this.increment(movement, session)
      : this.decrement(movement, session);
  }

  /**
   * Goods bought in: increments stock and moves the ingredient's standard cost to the weighted
   * average of what was on hand and what just arrived, so stock value follows real prices.
   */
  async receive(
    input: MovementInput,
    session: ClientSession,
  ): Promise<StockMovement> {
    const movement = await this.receiveProduced(input, session);
    this.pendingReceipts.get(session)?.push({
      movementId: String((movement as { _id?: unknown })._id),
      ingredientId: input.ingredientId,
      supplierId: input.supplierId ?? null,
      unit: input.unit,
      unitCost: input.unitCost,
    });
    return movement;
  }

  /** The same averaging for goods the kitchen made, which no supplier's prices are compared with. */
  async receiveProduced(
    input: MovementInput,
    session: ClientSession,
  ): Promise<StockMovement> {
    const [currentCost, onHandQuantity] = [
      await this.ingredientsService.getCost(input.ingredientId, session),
      await this.sumQuantity(input.ingredientId, session),
    ];
    const cost = movingAverageCost({
      onHandQuantity,
      currentCost,
      receivedQuantity: input.quantity,
      receivedCost: input.unitCost,
    });
    if (cost !== currentCost) {
      await this.ingredientsService.setCost(input.ingredientId, cost, session);
    }
    return this.increment(input, session);
  }

  private async sumQuantity(
    ingredientId: string,
    session?: ClientSession,
  ): Promise<number> {
    const rows = await this.zoneStockModel
      .find({ ingredientId })
      .session(session ?? null)
      .lean();
    return rows.reduce((sum, row) => sum + row.quantity, 0);
  }

  /** Whole-restaurant quantity of each ingredient. */
  private async sumQuantities(
    ingredientIds: string[],
  ): Promise<Map<string, number>> {
    const rows = await this.zoneStockModel
      .find({ ingredientId: { $in: ingredientIds } })
      .lean();
    const totals = new Map<string, number>();
    for (const row of rows) {
      const id = row.ingredientId.toString();
      totals.set(id, (totals.get(id) ?? 0) + row.quantity);
    }
    return totals;
  }

  /** Atomic primitive: always increases stock, upserts the ZoneStock row. Requires a session. */
  async increment(
    input: MovementInput,
    session: ClientSession,
  ): Promise<StockMovement> {
    await this.zoneStockModel.findOneAndUpdate(
      { ingredientId: input.ingredientId, zoneId: input.zoneId },
      { $inc: { quantity: input.quantity } },
      { upsert: true, returnDocument: 'after', session },
    );
    const lots = await this.stockLotsService.add(input, session);
    this.trackChange(input, input.quantity, session);
    return this.stockMovementsService.record(
      { ...input, lots, totalCost: round2(input.unitCost * input.quantity) },
      session,
    );
  }

  /**
   * Atomic primitive: decreases stock only if enough is available (conditional $gte match),
   * otherwise throws without writing a movement (plan.md §40 -- no negative inventory).
   * Requires a session.
   */
  async decrement(
    input: MovementInput,
    session: ClientSession,
  ): Promise<StockMovement> {
    const updated = await this.zoneStockModel.findOneAndUpdate(
      {
        ingredientId: input.ingredientId,
        zoneId: input.zoneId,
        quantity: { $gte: input.quantity - FLOAT_NOISE },
      },
      { $inc: { quantity: -input.quantity } },
      { returnDocument: 'after', session },
    );
    if (!updated) {
      throw new ConflictException('สต๊อกไม่เพียงพอ');
    }
    const exact = Math.max(roundQuantity(updated.quantity), 0);
    if (
      exact !== updated.quantity &&
      Math.abs(exact - updated.quantity) < FLOAT_NOISE
    ) {
      await this.zoneStockModel.updateOne(
        { _id: updated._id },
        { $set: { quantity: exact } },
        { session },
      );
    }
    const lots = await this.stockLotsService.take(
      input,
      roundQuantity(updated.quantity + input.quantity),
      session,
    );
    this.trackChange(input, -input.quantity, session);
    return this.stockMovementsService.record(
      { ...input, lots, totalCost: round2(input.unitCost * input.quantity) },
      session,
    );
  }

  /** Runs `fn` inside a MongoDB session/transaction, always ending the session afterwards. */
  async withTransaction<T>(
    fn: (session: ClientSession) => Promise<T>,
  ): Promise<T> {
    const session = await this.connection.startSession();
    try {
      let result: T | undefined;
      await session.withTransaction(async () => {
        // Fresh on every attempt: MongoDB may run the callback again after a write conflict.
        this.pendingChanges.set(session, new Map());
        this.pendingReceipts.set(session, []);
        result = await fn(session);
      });
      const changes = this.pendingChanges.get(session);
      if (changes) {
        // After commit and not awaited: an alert must never slow down or fail the stock change.
        void this.notifyStockRunningLow(changes);
        void this.notifyZonesRunningLow(changes);
      }
      const receipts = this.pendingReceipts.get(session);
      if (receipts?.length) {
        void this.priceAlertsService.check(receipts);
      }
      return result as T;
    } finally {
      await session.endSession();
    }
  }

  /** Puts an expiry date on stock that has none (goods from before tracking was switched on). */
  async dateUndatedStock(input: {
    ingredientId: string;
    zoneId: string;
    quantity: number;
    expiresOn: string;
  }): Promise<void> {
    const rule = await this.ingredientsService.getExpiryRule(
      input.ingredientId,
    );
    if (!rule.trackExpiry) {
      throw new BadRequestException(
        'วัตถุดิบนี้ไม่ได้เปิดใช้วันหมดอายุ เปิดได้ที่หน้าตั้งค่าการสั่งซื้อ',
      );
    }
    await this.withTransaction(async (session) => {
      // Writing the row (updatedAt) makes stock movements of the same item wait for this.
      const stock = await this.zoneStockModel.findOneAndUpdate(
        { ingredientId: input.ingredientId, zoneId: input.zoneId },
        { $set: { updatedAt: new Date() } },
        { returnDocument: 'after', session },
      );
      await this.stockLotsService.dateUndated(
        input,
        stock?.quantity ?? 0,
        session,
      );
    });
  }

  private trackChange(
    input: MovementInput,
    delta: number,
    session: ClientSession,
  ): void {
    // A base-unit change rewrites the number, not the amount of goods.
    if (input.movementType.startsWith('UNIT_CHANGE')) {
      return;
    }
    const changes = this.pendingChanges.get(session);
    if (!changes) {
      return;
    }
    const byZone = changes.get(input.ingredientId) ?? new Map<string, number>();
    byZone.set(input.zoneId, (byZone.get(input.zoneId) ?? 0) + delta);
    changes.set(input.ingredientId, byZone);
  }

  /** Tells the people who restock when this change pushed an item to its minimum or to zero. */
  private async notifyStockRunningLow(changes: StockChanges): Promise<void> {
    try {
      const reduced = [...changes]
        .map(
          ([ingredientId, byZone]) =>
            [
              ingredientId,
              [...byZone.values()].reduce((sum, delta) => sum + delta, 0),
            ] as const,
        )
        .filter(([, delta]) => delta < 0);
      const low: string[] = [];
      const out: string[] = [];
      const ids = reduced.map(([ingredientId]) => ingredientId);
      if (ids.length === 0) {
        return;
      }
      const [ingredients, totals] = await Promise.all([
        this.ingredientsService.findManyWithUnit(ids),
        this.sumQuantities(ids),
      ]);
      for (const [ingredientId, delta] of reduced) {
        const ingredient = ingredients.get(ingredientId)!;
        const total = roundQuantity(totals.get(ingredientId) ?? 0);
        const status = resolveStockStatus(total, ingredient.minimumStock);
        const previous = resolveStockStatus(
          roundQuantity(total - delta),
          ingredient.minimumStock,
        );
        if (status === previous || status === 'NORMAL') {
          continue;
        }
        (status === 'OUT_OF_STOCK' ? out : low).push(ingredient.name);
      }
      if (low.length + out.length === 0) {
        return;
      }
      const parts = [
        out.length > 0 ? `หมดแล้ว: ${summarizeNames(out)}` : null,
        low.length > 0 ? `ใกล้หมด: ${summarizeNames(low)}` : null,
      ].filter(Boolean);
      await this.notificationsService.notifyByPermission({
        permissions: [
          PERMISSION_CODES.PURCHASING_CREATE,
          PERMISSION_CODES.INVENTORY_CREATE,
        ],
        type: 'STOCK_LOW',
        title: out.length > 0 ? 'มีของหมดสต๊อก' : 'มีของใกล้หมด',
        message: parts.join(' · '),
        entity: 'Ingredient',
        entityId:
          reduced.length === 1 && Types.ObjectId.isValid(reduced[0][0])
            ? reduced[0][0]
            : null,
      });
    } catch (error) {
      this.logger.error(
        'Failed to send the low-stock notification',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  /** Tells the people who requisition for a zone when this change took an item to that zone's minimum. */
  private async notifyZonesRunningLow(changes: StockChanges): Promise<void> {
    try {
      const reduced = [...changes].flatMap(([ingredientId, byZone]) =>
        [...byZone]
          .filter(([, delta]) => delta < 0)
          .map(([zoneId, delta]) => ({ ingredientId, zoneId, delta })),
      );
      if (reduced.length === 0) {
        return;
      }
      const ingredients = await this.ingredientsService.findManyWithUnit(
        reduced.map((row) => row.ingredientId),
      );
      const watched = reduced.flatMap((row) => {
        const ingredient = ingredients.get(row.ingredientId)!;
        const minimum = zoneMinimumOf(ingredient, row.zoneId);
        return minimum > 0 ? [{ ...row, name: ingredient.name, minimum }] : [];
      });
      const lowByZone = new Map<string, string[]>();
      for (const zoneId of new Set(watched.map((row) => row.zoneId))) {
        const rows = watched.filter((row) => row.zoneId === zoneId);
        const quantities = await this.getQuantities(
          zoneId,
          rows.map((row) => row.ingredientId),
        );
        const crossed = rows.filter((row) => {
          const now = quantities.get(row.ingredientId) ?? 0;
          return (
            now <= row.minimum && roundQuantity(now - row.delta) > row.minimum
          );
        });
        if (crossed.length > 0) {
          lowByZone.set(
            zoneId,
            crossed.map((row) => row.name),
          );
        }
      }
      for (const [zoneId, names] of lowByZone) {
        const zone = await this.zonesService.findById(zoneId);
        await this.notificationsService.notifyByPermission({
          permissions: [PERMISSION_CODES.REQUISITION_CREATE],
          zoneId,
          type: 'STOCK_LOW',
          title: `ของใน ${zone.name} ถึงขั้นต่ำ`,
          message: `ควรเบิกเพิ่ม: ${summarizeNames(names)}`,
          entity: 'Zone',
          entityId: zoneId,
        });
      }
    } catch (error) {
      this.logger.error(
        'Failed to send the low-stock notification of a zone',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}

/** Goods that are already past their date must not be taken in as usable stock. */
export function assertNotExpired(items: Array<{ expiresOn?: string }>): void {
  const today = businessDate();
  if (items.some((item) => item.expiresOn && item.expiresOn < today)) {
    throw new BadRequestException('มีรายการที่วันหมดอายุผ่านไปแล้ว');
  }
}

const NAMES_IN_MESSAGE = 5;

/**
 * 0.3 - 0.2 leaves 0.09999999999999998: near enough to 0.1 to use up. Far below the smallest
 * quantity we store (0.0001), so it never lets anyone take more than there is.
 */
const FLOAT_NOISE = 1e-6;

function summarizeNames(names: string[]): string {
  const rest = names.length - NAMES_IN_MESSAGE;
  const shown = names.slice(0, NAMES_IN_MESSAGE).join(', ');
  return rest > 0 ? `${shown} และอีก ${rest} รายการ` : shown;
}
