import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import type { ZoneLookupService } from '../common/decorators/zone-scope.decorator';
import { addDays, businessDate } from '../common/utils/business-date.util';
import { IngredientsService } from '../ingredients/ingredients.service';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import type {
  MovementLot,
  MovementType,
} from '../stock-movements/schemas/stock-movement.schema';
import { allocateLots, type LotTakeMode } from './lot-allocation.util';
import { StockLot, StockLotDocument } from './schemas/stock-lot.schema';

export interface LotChange {
  ingredientId: string;
  zoneId: string;
  quantity: number;
  movementType: MovementType;
  supplierId?: string | null;
  /** Expiry of goods coming in; defaults to today + the ingredient's shelf life. */
  expiresOn?: string | null;
  /** Dates carried over from another zone (transfers). */
  lots?: MovementLot[];
  /** Waste: the lot the person pointed at. */
  preferredLotId?: string | null;
}

/** Newly arrived or newly made goods get a date automatically; corrections stay undated. */
const DATED_ON_ARRIVAL: MovementType[] = ['STOCK_IN', 'PRODUCTION_IN'];

const TAKE_MODE: Partial<Record<MovementType, LotTakeMode>> = {
  WASTE: 'DISCARD',
  ADJUSTMENT_OUT: 'CORRECT',
};

@Injectable()
export class StockLotsService implements ZoneLookupService {
  constructor(
    @InjectModel(StockLot.name)
    private readonly lotModel: Model<StockLotDocument>,
    private readonly ingredientsService: IngredientsService,
  ) {}

  /** Records the dates of goods coming in. Returns what was dated, for the movement. */
  async add(change: LotChange, session: ClientSession): Promise<MovementLot[]> {
    // A base-unit change rewrites lots through scale().
    if (change.movementType.startsWith('UNIT_CHANGE')) {
      return [];
    }
    const slices = change.lots ?? (await this.arrivalLot(change, session));
    for (const slice of slices) {
      await this.lotModel.updateOne(
        {
          ingredientId: change.ingredientId,
          zoneId: change.zoneId,
          expiresOn: slice.expiresOn,
          receivedOn: slice.receivedOn,
          supplierId: slice.supplierId,
        },
        { $inc: { quantity: slice.quantity } },
        { upsert: true, session },
      );
    }
    return slices;
  }

  /**
   * Takes goods out, soonest expiry first. Call it after the ZoneStock row was updated in the same
   * transaction: that write is what makes concurrent removals wait for each other.
   */
  async take(
    change: LotChange,
    onHandBefore: number,
    session: ClientSession,
  ): Promise<MovementLot[]> {
    if (change.movementType.startsWith('UNIT_CHANGE')) {
      return [];
    }
    const lots = await this.lotModel
      .find({ ingredientId: change.ingredientId, zoneId: change.zoneId })
      .session(session)
      .lean();
    if (lots.length === 0) {
      return [];
    }
    const { takes, missing } = allocateLots({
      lots: lots.map((lot) => ({
        id: lot._id.toString(),
        expiresOn: lot.expiresOn,
        quantity: lot.quantity,
      })),
      onHand: onHandBefore,
      quantity: change.quantity,
      mode: TAKE_MODE[change.movementType] ?? 'USE',
      today: businessDate(),
      preferredLotId: change.preferredLotId,
    });
    if (missing > 0) {
      const ingredient = await this.ingredientsService.findByIdWithUnit(
        change.ingredientId,
      );
      throw new ExpiredStockException(
        `"${ingredient.name}" ที่ยังไม่หมดอายุมีไม่พอ ขาด ${missing} ${ingredient.baseUnitId.name} ของที่หมดอายุแล้วต้องแจ้งเป็นของเสีย`,
      );
    }
    const byId = new Map(lots.map((lot) => [lot._id.toString(), lot]));
    const slices: MovementLot[] = [];
    for (const { lotId, quantity } of takes) {
      const lot = byId.get(lotId)!;
      const left = roundQuantity(lot.quantity - quantity);
      if (left > 0) {
        await this.lotModel.updateOne(
          { _id: lot._id },
          { $set: { quantity: left } },
          { session },
        );
      } else {
        await this.lotModel.deleteOne({ _id: lot._id }, { session });
      }
      slices.push({
        expiresOn: lot.expiresOn,
        receivedOn: lot.receivedOn,
        supplierId: lot.supplierId,
        quantity,
      });
    }
    return slices;
  }

  /** The base unit changed: 1 old unit = `factor` new ones. */
  async scale(
    ingredientId: string,
    factor: number,
    session: ClientSession,
  ): Promise<void> {
    const lots = await this.lotModel
      .find({ ingredientId })
      .session(session)
      .lean();
    for (const lot of lots) {
      await this.lotModel.updateOne(
        { _id: lot._id },
        { $set: { quantity: roundQuantity(lot.quantity * factor) } },
        { session },
      );
    }
  }

  /** Tracking was switched off: the stock itself stays, it just has no dates any more. */
  async forget(ingredientIds: string[]): Promise<void> {
    if (ingredientIds.length > 0) {
      await this.lotModel.deleteMany({ ingredientId: { $in: ingredientIds } });
    }
  }

  findAll(filter: {
    zoneIds?: string[];
    ingredientIds?: string[];
  }): Promise<Array<StockLot & { _id: Types.ObjectId }>> {
    return this.lotModel
      .find({
        ...(filter.zoneIds ? { zoneId: { $in: filter.zoneIds } } : {}),
        ...(filter.ingredientIds
          ? { ingredientId: { $in: filter.ingredientIds } }
          : {}),
      })
      .sort({ expiresOn: 1 })
      .lean();
  }

  /** Expired quantity per ingredient: still on the shelf, but nobody may use it. */
  async getExpired(zoneId?: string): Promise<Map<string, number>> {
    const lots = await this.lotModel
      .find({
        expiresOn: { $lt: businessDate() },
        ...(zoneId ? { zoneId } : {}),
      })
      .lean();
    const result = new Map<string, number>();
    for (const lot of lots) {
      const id = lot.ingredientId.toString();
      result.set(id, roundQuantity((result.get(id) ?? 0) + lot.quantity));
    }
    return result;
  }

  async findById(id: string): Promise<StockLot & { _id: Types.ObjectId }> {
    const lot = await this.lotModel.findById(id).lean();
    if (!lot) {
      throw new NotFoundException('ไม่พบล็อตนี้ อาจถูกใช้หมดไปแล้ว');
    }
    return lot;
  }

  async findZoneIdById(id: string, field: string): Promise<string> {
    if (field !== 'zoneId') {
      throw new BadRequestException(`StockLot has no zone field "${field}"`);
    }
    return (await this.findById(id)).zoneId.toString();
  }

  async setExpiry(
    id: string,
    expiresOn: string,
  ): Promise<{ before: string; lot: StockLot }> {
    const before = await this.lotModel
      .findOneAndUpdate(
        { _id: id },
        { $set: { expiresOn } },
        { returnDocument: 'before' },
      )
      .lean();
    if (!before) {
      throw new NotFoundException('ไม่พบล็อตนี้ อาจถูกใช้หมดไปแล้ว');
    }
    return { before: before.expiresOn, lot: { ...before, expiresOn } };
  }

  /** Puts a date on stock that has none. `onHand` must be read in the same transaction. */
  async dateUndated(
    input: {
      ingredientId: string;
      zoneId: string;
      quantity: number;
      expiresOn: string;
    },
    onHand: number,
    session: ClientSession,
  ): Promise<void> {
    const lots = await this.lotModel
      .find({ ingredientId: input.ingredientId, zoneId: input.zoneId })
      .session(session)
      .lean();
    const undated = roundQuantity(
      onHand - lots.reduce((sum, lot) => sum + lot.quantity, 0),
    );
    if (input.quantity > undated) {
      throw new ConflictException(
        `ของที่ยังไม่มีวันหมดอายุเหลือ ${Math.max(0, undated)} กรุณาโหลดหน้าใหม่`,
      );
    }
    await this.add(
      {
        ...input,
        movementType: 'ADJUSTMENT_IN',
        lots: [
          {
            expiresOn: input.expiresOn,
            receivedOn: businessDate(),
            supplierId: null,
            quantity: input.quantity,
          },
        ],
      },
      session,
    );
  }

  private async arrivalLot(
    change: LotChange,
    session: ClientSession,
  ): Promise<MovementLot[]> {
    if (!DATED_ON_ARRIVAL.includes(change.movementType)) {
      return [];
    }
    const rule = await this.ingredientsService.getExpiryRule(
      change.ingredientId,
      session,
    );
    if (!rule.trackExpiry) {
      return [];
    }
    const today = businessDate();
    const expiresOn =
      change.expiresOn ??
      (rule.shelfLifeDays ? addDays(today, rule.shelfLifeDays) : null);
    if (!expiresOn) {
      return [];
    }
    return [
      {
        expiresOn,
        receivedOn: today,
        supplierId: change.supplierId
          ? new Types.ObjectId(change.supplierId)
          : null,
        quantity: change.quantity,
      },
    ];
  }
}

/** Enough stock exists, but part of it is past its date. */
export class ExpiredStockException extends ConflictException {}
