import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { Unit, UnitDocument, UnitType } from '../units/schemas/unit.schema';
import {
  CreateIngredientDto,
  IngredientUnitConversionDto,
} from './dto/create-ingredient.dto';
import { UpdateIngredientDto } from './dto/update-ingredient.dto';
import type { BulkPricingItemDto } from './dto/bulk-pricing.dto';
import type { BulkPurchasingItemDto } from './dto/bulk-purchasing.dto';
import type { BaseUnitChangeFields } from './base-unit-change.util';
import type { ZoneMinimumItemDto } from './dto/zone-minimums.dto';
import {
  Ingredient,
  IngredientDocument,
  type ZoneMinimum,
} from './schemas/ingredient.schema';
import { toZoneMinimums, type ZoneMinimumValue } from './zone-minimum.util';
import { resolveConversionFactor, roundQuantity } from './unit-conversion.util';

export interface PopulatedUnit {
  _id: Types.ObjectId;
  code: string;
  name: string;
  type: UnitType;
  conversionFactor: number;
}

/** Ingredient with its base unit resolved -- used by inventory/requisitions to snapshot unit + cost. */
export interface IngredientWithUnit {
  _id: Types.ObjectId;
  code: string;
  name: string;
  categoryId: Types.ObjectId;
  defaultCost: number;
  minimumStock: number;
  maximumStock: number;
  status: 'ACTIVE' | 'INACTIVE';
  baseUnitId: PopulatedUnit;
  unitConversions?: Array<{ unitId: Types.ObjectId; factor: number }>;
  zoneMinimums?: ZoneMinimum[];
  consignmentOwner?: string | null;
}

/** A quantity a user entered in some unit, normalized to the ingredient's base unit. */
export interface ResolvedQuantity {
  ingredient: IngredientWithUnit;
  /** Quantity in the ingredient's base unit -- what ZoneStock and StockMovement.quantity hold. */
  baseQuantity: number;
  baseUnit: string;
  /** 1 input unit = factor x base unit. */
  factor: number;
  inputQuantity: number;
  inputUnit: string;
}

export interface QuantityInput {
  ingredientId: string;
  quantity: number;
  /** Default: the ingredient's base unit. */
  unitId?: string | null;
}

interface PricingFields {
  defaultCost: number;
  minimumStock: number;
}

export interface PricingChange {
  ingredientId: string;
  before: PricingFields;
  after: PricingFields;
}

export interface ZoneMinimumsChange {
  ingredientId: string;
  before: { zoneMinimums: ZoneMinimumValue[] };
  after: { zoneMinimums: ZoneMinimumValue[] };
}

export interface PurchasingFields {
  preferredSupplierId: string | null;
  leadTimeDays: number;
  trackExpiry: boolean;
  shelfLifeDays: number | null;
}

export interface PurchasingChange {
  ingredientId: string;
  before: PurchasingFields;
  after: PurchasingFields;
}

@Injectable()
export class IngredientsService {
  constructor(
    @InjectModel(Ingredient.name)
    private readonly ingredientModel: Model<IngredientDocument>,
    @InjectModel(Unit.name)
    private readonly unitModel: Model<UnitDocument>,
  ) {}

  findAll(ids?: string[]): Promise<Ingredient[]> {
    return this.ingredientModel
      .find(ids ? { _id: { $in: ids } } : {})
      .sort({ name: 1 })
      .lean();
  }

  async findById(id: string): Promise<Ingredient> {
    const ingredient = await this.ingredientModel.findById(id).lean();
    if (!ingredient) {
      throw new NotFoundException('ไม่พบวัตถุดิบนี้');
    }
    return ingredient;
  }

  async findByIdWithUnit(id: string): Promise<IngredientWithUnit> {
    const ingredient = await this.ingredientModel
      .findById(id)
      .populate<{ baseUnitId: PopulatedUnit }>('baseUnitId')
      .lean();
    if (!ingredient) {
      throw new NotFoundException('ไม่พบวัตถุดิบนี้');
    }
    return ingredient;
  }

  /** Many ingredients in one round trip, by id. Fails like findByIdWithUnit when one is missing. */
  async findManyWithUnit(
    ids: string[],
  ): Promise<Map<string, IngredientWithUnit>> {
    const unique = [...new Set(ids)];
    const ingredients = await this.ingredientModel
      .find({ _id: { $in: unique } })
      .populate<{ baseUnitId: PopulatedUnit }>('baseUnitId')
      .lean();
    if (ingredients.length !== unique.length) {
      throw new NotFoundException('ไม่พบวัตถุดิบนี้');
    }
    return new Map(ingredients.map((row) => [row._id.toString(), row]));
  }

  /** resolveQuantity for a whole list, in the same order, in two round trips instead of two per item. */
  async resolveQuantities(items: QuantityInput[]): Promise<ResolvedQuantity[]> {
    const unitIds = [
      ...new Set(items.flatMap((item) => (item.unitId ? [item.unitId] : []))),
    ];
    const [ingredients, units] = await Promise.all([
      this.findManyWithUnit(items.map((item) => item.ingredientId)),
      unitIds.length > 0
        ? this.unitModel.find({ _id: { $in: unitIds } }).lean()
        : [],
    ]);
    const unitById = new Map(units.map((unit) => [unit._id.toString(), unit]));
    return items.map((item) =>
      toBaseUnit(
        ingredients.get(item.ingredientId)!,
        item.quantity,
        item.unitId,
        item.unitId ? unitById.get(item.unitId) : undefined,
      ),
    );
  }

  /**
   * Converts a quantity entered in `unitId` (default: the base unit) to the ingredient's base
   * unit. Every stock-affecting flow calls this before touching InventoryService, so ZoneStock
   * always holds a single unit per ingredient while staff can still key in ลัง/ถุง/กรัม.
   */
  async resolveQuantity(
    ingredientId: string,
    quantity: number,
    unitId?: string | null,
  ): Promise<ResolvedQuantity> {
    const ingredient = await this.findByIdWithUnit(ingredientId);
    const isBase = !unitId || unitId === ingredient.baseUnitId._id.toString();
    const unit = isBase ? null : await this.unitModel.findById(unitId).lean();
    return toBaseUnit(ingredient, quantity, unitId, unit);
  }

  async create(dto: CreateIngredientDto): Promise<Ingredient> {
    const existing = await this.ingredientModel
      .findOne({ code: dto.code.toUpperCase() })
      .lean();
    if (existing) {
      throw new ConflictException('มีรหัสวัตถุดิบนี้อยู่แล้ว');
    }
    await this.assertValidConversions(dto.baseUnitId, dto.unitConversions);
    const created = await this.ingredientModel.create({
      ...dto,
      ...normalizeExtras(dto),
      code: dto.code.toUpperCase(),
    });
    return created.toObject();
  }

  async update(id: string, dto: UpdateIngredientDto): Promise<Ingredient> {
    if (dto.unitConversions || dto.baseUnitId) {
      const current = await this.findById(id);
      if (dto.baseUnitId && dto.baseUnitId !== current.baseUnitId.toString()) {
        // Stock, cost and pack sizes are all stored per base unit -- changing it here would
        // silently reinterpret them. POST /inventory/base-unit-change converts everything.
        throw new BadRequestException(
          'เปลี่ยนหน่วยหลักผ่านปุ่ม "เปลี่ยนหน่วยหลัก" เพื่อให้ระบบแปลงสต๊อกและต้นทุนให้',
        );
      }
      await this.assertValidConversions(
        dto.baseUnitId ?? current.baseUnitId.toString(),
        dto.unitConversions ??
          current.unitConversions.map((conversion) => ({
            unitId: conversion.unitId.toString(),
            factor: conversion.factor,
          })),
      );
    }
    const updated = await this.ingredientModel
      .findByIdAndUpdate(
        id,
        { ...dto, ...normalizeExtras(dto) },
        { returnDocument: 'after' },
      )
      .lean();
    if (!updated) {
      throw new NotFoundException('ไม่พบวัตถุดิบนี้');
    }
    return updated;
  }

  /**
   * Sets cost and/or minimum on many ingredients at once. Only the fields sent are written, so a
   * cost the system averaged in the meantime is never overwritten by an untouched box. Returns
   * the changed ones with their old and new values for the audit log.
   */
  async updatePricing(items: BulkPricingItemDto[]): Promise<PricingChange[]> {
    const current = await this.ingredientModel
      .find({ _id: { $in: items.map((item) => item.ingredientId) } })
      .select('defaultCost minimumStock')
      .lean();
    if (current.length !== items.length) {
      throw new NotFoundException('ไม่พบวัตถุดิบบางรายการ กรุณาโหลดหน้าใหม่');
    }
    const byId = new Map(current.map((row) => [row._id.toString(), row]));
    const changes: PricingChange[] = [];
    for (const item of items) {
      const row = byId.get(item.ingredientId)!;
      const before = {
        defaultCost: row.defaultCost,
        minimumStock: row.minimumStock,
      };
      const after = {
        defaultCost: item.defaultCost ?? row.defaultCost,
        minimumStock: item.minimumStock ?? row.minimumStock,
      };
      if (
        after.defaultCost !== before.defaultCost ||
        after.minimumStock !== before.minimumStock
      ) {
        changes.push({ ingredientId: item.ingredientId, before, after });
      }
    }
    if (changes.length > 0) {
      const sent = new Map(items.map((item) => [item.ingredientId, item]));
      await this.ingredientModel.bulkWrite(
        changes.map(({ ingredientId }) => {
          const { defaultCost, minimumStock } = sent.get(ingredientId)!;
          return {
            updateOne: {
              filter: { _id: new Types.ObjectId(ingredientId) },
              update: {
                $set: {
                  ...(defaultCost !== undefined ? { defaultCost } : {}),
                  ...(minimumStock !== undefined ? { minimumStock } : {}),
                },
              },
            },
          };
        }),
      );
    }
    return changes;
  }

  /**
   * Sets one zone's minimum on many ingredients; 0 takes it away. The other zones' minimums are
   * left alone, also when two people save different zones at the same time.
   */
  async updateZoneMinimums(
    zoneId: string,
    items: ZoneMinimumItemDto[],
  ): Promise<ZoneMinimumsChange[]> {
    const current = await this.ingredientModel
      .find({ _id: { $in: items.map((item) => item.ingredientId) } })
      .select('zoneMinimums')
      .lean();
    if (current.length !== items.length) {
      throw new NotFoundException('ไม่พบวัตถุดิบบางรายการ กรุณาโหลดหน้าใหม่');
    }
    const byId = new Map(
      current.map((row) => [
        row._id.toString(),
        toZoneMinimums(row.zoneMinimums),
      ]),
    );
    const changes = items.flatMap(
      ({ ingredientId, minimumStock }): ZoneMinimumsChange[] => {
        const before = byId.get(ingredientId)!;
        const quantity = roundQuantity(minimumStock);
        const saved = before.find((row) => row.zoneId === zoneId)?.quantity;
        if ((saved ?? 0) === quantity) {
          return [];
        }
        const others = before.filter((row) => row.zoneId !== zoneId);
        return [
          {
            ingredientId,
            before: { zoneMinimums: before },
            after: {
              zoneMinimums:
                quantity > 0 ? [...others, { zoneId, quantity }] : others,
            },
          },
        ];
      },
    );
    if (changes.length > 0) {
      const zone = new Types.ObjectId(zoneId);
      // In order: the old row goes, then the new one comes.
      await this.ingredientModel.bulkWrite(
        changes.flatMap(({ ingredientId, after }) => {
          const filter = { _id: new Types.ObjectId(ingredientId) };
          const row = after.zoneMinimums.find((item) => item.zoneId === zoneId);
          return [
            {
              updateOne: {
                filter,
                update: { $pull: { zoneMinimums: { zoneId: zone } } },
              },
            },
            ...(row
              ? [
                  {
                    updateOne: {
                      filter,
                      update: {
                        $push: {
                          zoneMinimums: {
                            zoneId: zone,
                            quantity: row.quantity,
                          },
                        },
                      },
                    },
                  },
                ]
              : []),
          ];
        }),
      );
    }
    return changes;
  }

  /** Supplier, delivery time and expiry rules for many ingredients; only the fields sent change. */
  async updatePurchasing(
    items: BulkPurchasingItemDto[],
  ): Promise<PurchasingChange[]> {
    const current = await this.ingredientModel
      .find({ _id: { $in: items.map((item) => item.ingredientId) } })
      .select('name preferredSupplierId leadTimeDays trackExpiry shelfLifeDays')
      .lean();
    if (current.length !== items.length) {
      throw new NotFoundException('ไม่พบวัตถุดิบบางรายการ กรุณาโหลดหน้าใหม่');
    }
    const byId = new Map(current.map((row) => [row._id.toString(), row]));
    const changes: PurchasingChange[] = [];
    for (const { ingredientId, ...sent } of items) {
      const row = byId.get(ingredientId)!;
      const before: PurchasingFields = {
        preferredSupplierId: row.preferredSupplierId?.toString() ?? null,
        leadTimeDays: row.leadTimeDays ?? 1,
        trackExpiry: row.trackExpiry ?? false,
        shelfLifeDays: row.shelfLifeDays ?? null,
      };
      const after: PurchasingFields = {
        preferredSupplierId:
          sent.preferredSupplierId === undefined
            ? before.preferredSupplierId
            : sent.preferredSupplierId,
        leadTimeDays: sent.leadTimeDays ?? before.leadTimeDays,
        trackExpiry: sent.trackExpiry ?? before.trackExpiry,
        shelfLifeDays:
          sent.shelfLifeDays === undefined
            ? before.shelfLifeDays
            : sent.shelfLifeDays,
      };
      if (after.trackExpiry && !after.shelfLifeDays) {
        throw new BadRequestException(
          `กรุณาใส่จำนวนวันที่เก็บได้ของ "${row.name}"`,
        );
      }
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        changes.push({ ingredientId, before, after });
      }
    }
    if (changes.length > 0) {
      await this.ingredientModel.bulkWrite(
        changes.map(({ ingredientId, after }) => ({
          updateOne: {
            filter: { _id: new Types.ObjectId(ingredientId) },
            update: {
              $set: {
                ...after,
                preferredSupplierId: after.preferredSupplierId
                  ? new Types.ObjectId(after.preferredSupplierId)
                  : null,
              },
            },
          },
        })),
      );
    }
    return changes;
  }

  async getExpiryRule(
    id: string,
    session?: ClientSession,
  ): Promise<{ trackExpiry: boolean; shelfLifeDays: number | null }> {
    const ingredient = await this.ingredientModel
      .findById(id)
      .select('trackExpiry shelfLifeDays')
      .session(session ?? null)
      .lean();
    return {
      trackExpiry: ingredient?.trackExpiry ?? false,
      shelfLifeDays: ingredient?.shelfLifeDays ?? null,
    };
  }

  /** Current cost read inside the caller's transaction (see InventoryService.receive). */
  async getCost(id: string, session: ClientSession): Promise<number> {
    const ingredient = await this.ingredientModel
      .findById(id)
      .select('defaultCost')
      .session(session)
      .lean();
    return ingredient?.defaultCost ?? 0;
  }

  async setCost(
    id: string,
    defaultCost: number,
    session: ClientSession,
  ): Promise<void> {
    await this.ingredientModel.updateOne(
      { _id: id },
      { $set: { defaultCost } },
      { session },
    );
  }

  /**
   * Swaps the base unit inside the caller's transaction, only if it is still `fromBaseUnitId`
   * (a concurrent change makes this throw instead of converting twice). Called by
   * BaseUnitChangeService together with the ZoneStock conversion.
   */
  async applyBaseUnitChange(
    id: string,
    fromBaseUnitId: string,
    toBaseUnitId: string,
    fields: BaseUnitChangeFields,
    session: ClientSession,
  ): Promise<void> {
    const result = await this.ingredientModel.updateOne(
      { _id: id, baseUnitId: fromBaseUnitId },
      {
        $set: {
          baseUnitId: new Types.ObjectId(toBaseUnitId),
          unitConversions: fields.unitConversions.map((conversion) => ({
            unitId: new Types.ObjectId(conversion.unitId),
            factor: conversion.factor,
          })),
          defaultCost: fields.defaultCost,
          minimumStock: fields.minimumStock,
          maximumStock: fields.maximumStock,
          zoneMinimums: fields.zoneMinimums.map((row) => ({
            zoneId: new Types.ObjectId(row.zoneId),
            quantity: row.quantity,
          })),
        },
      },
      { session },
    );
    if (result.matchedCount === 0) {
      throw new ConflictException(
        'หน่วยหลักของวัตถุดิบนี้ถูกเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่',
      );
    }
  }

  private async assertValidConversions(
    baseUnitId: string,
    conversions: IngredientUnitConversionDto[] | undefined,
  ): Promise<void> {
    if (!conversions || conversions.length === 0) {
      return;
    }
    if (conversions.some((conversion) => conversion.unitId === baseUnitId)) {
      throw new BadRequestException(
        'หน่วยแปลงต้องไม่ซ้ำกับหน่วยหลักของวัตถุดิบ',
      );
    }
    const unitIds = conversions.map((conversion) => conversion.unitId);
    const found = await this.unitModel.countDocuments({
      _id: { $in: unitIds },
    });
    if (found !== new Set(unitIds).size) {
      throw new BadRequestException('ไม่พบหน่วยนับบางรายการในการแปลงหน่วย');
    }
  }
}

/** Trims/dedupes tags and turns a blank consignment owner into null (= restaurant-owned). */
function normalizeExtras(
  dto: Pick<UpdateIngredientDto, 'tags' | 'consignmentOwner'>,
): Partial<Pick<Ingredient, 'tags' | 'consignmentOwner'>> {
  const extras: Partial<Pick<Ingredient, 'tags' | 'consignmentOwner'>> = {};
  if (dto.tags) {
    extras.tags = [
      ...new Set(dto.tags.map((tag) => tag.trim()).filter(Boolean)),
    ];
  }
  if (dto.consignmentOwner !== undefined) {
    extras.consignmentOwner = dto.consignmentOwner?.trim() || null;
  }
  return extras;
}

function toBaseUnit(
  ingredient: IngredientWithUnit,
  quantity: number,
  unitId: string | null | undefined,
  /** The unit behind `unitId`; only needed when it is not the base unit. */
  unit: (Unit & { _id: Types.ObjectId }) | null | undefined,
): ResolvedQuantity {
  const baseUnit = ingredient.baseUnitId;
  if (!unitId || unitId === baseUnit._id.toString()) {
    return {
      ingredient,
      baseQuantity: roundQuantity(quantity),
      baseUnit: baseUnit.code,
      factor: 1,
      inputQuantity: quantity,
      inputUnit: baseUnit.code,
    };
  }
  if (!unit) {
    throw new NotFoundException('ไม่พบหน่วยนับนี้');
  }
  const factor = resolveConversionFactor(
    baseUnit,
    unit,
    ingredient.unitConversions ?? [],
  );
  if (factor === null) {
    throw new BadRequestException(
      `วัตถุดิบ "${ingredient.name}" ไม่ได้ตั้งค่าการแปลงหน่วย ${unit.name} (${unit.code})`,
    );
  }
  return {
    ingredient,
    baseQuantity: roundQuantity(quantity * factor),
    baseUnit: baseUnit.code,
    factor,
    inputQuantity: quantity,
    inputUnit: unit.code,
  };
}
