import {
  BadRequestException,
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
  type BaseUnitChangeFields,
  convertIngredientToNewBase,
  suggestBaseUnitFactor,
} from '../ingredients/base-unit-change.util';
import { IngredientsService } from '../ingredients/ingredients.service';
import { toZoneMinimums } from '../ingredients/zone-minimum.util';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import {
  PurchaseOrder,
  PurchaseOrderDocument,
  type PurchaseOrderStatus,
} from '../purchasing/schemas/purchase-order.schema';
import {
  Requisition,
  RequisitionDocument,
  type RequisitionStatus,
} from '../requisitions/schemas/requisition.schema';
import {
  StockCount,
  StockCountDocument,
} from '../stock-counts/schemas/stock-count.schema';
import {
  Transfer,
  TransferDocument,
} from '../transfers/schemas/transfer.schema';
import { Unit, UnitDocument } from '../units/schemas/unit.schema';
import { Waste, WasteDocument } from '../waste/schemas/waste.schema';
import { StockLotsService } from './stock-lots.service';
import { ZonesService } from '../zones/zones.service';
import { BaseUnitChangeDto } from './dto/base-unit-change.dto';
import { InventoryService, type MovementInput } from './inventory.service';
import { ZoneStock, ZoneStockDocument } from './schemas/zone-stock.schema';

interface UnitSummary {
  id: string;
  code: string;
  name: string;
}

export type BaseUnitChangeBlockerCode =
  | 'FACTOR_REQUIRED'
  | 'UNIT_INACTIVE'
  | 'OPEN_DOCUMENTS'
  | 'NO_PERMISSION'
  | 'ZONE_SCOPE';

export interface BaseUnitChangeBlocker {
  code: BaseUnitChangeBlockerCode;
  message: string;
}

export interface BaseUnitChangePlan {
  ingredient: { id: string; code: string; name: string };
  fromUnit: UnitSummary;
  toUnit: UnitSummary;
  /** 1 fromUnit = suggestedFactor toUnit, when the system can work it out. */
  suggestedFactor: number | null;
  /** The factor the plan was computed with (the request's, else the suggestion). */
  factor: number | null;
  zones: Array<{
    zoneId: string;
    zoneName: string;
    before: number;
    after: number | null;
  }>;
  before: BaseUnitChangeFields;
  after: BaseUnitChangeFields | null;
  blockers: BaseUnitChangeBlocker[];
  applied: boolean;
}

/** Requisition/PO/count/waste/transfer states whose stored quantities are still waiting to move stock. */
const OPEN_REQUISITION: RequisitionStatus[] = [
  'DRAFT',
  'PENDING',
  'APPROVED',
  'PARTIALLY_FULFILLED',
];
const OPEN_PURCHASE_ORDER: PurchaseOrderStatus[] = [
  'DRAFT',
  'PENDING',
  'APPROVED',
  'PARTIALLY_RECEIVED',
];

/**
 * Changes an ingredient's base unit (e.g. ลัง -> ขวด) and re-expresses everything stored in
 * the old one: every zone's ZoneStock (posted as UNIT_CHANGE_IN/OUT movements, cost 0, so the
 * ledger still adds up), pack conversions, default cost and min/max levels -- all in one
 * transaction. Refused while open documents still hold quantities in the old unit.
 */
@Injectable()
export class BaseUnitChangeService {
  constructor(
    @InjectModel(ZoneStock.name)
    private readonly zoneStockModel: Model<ZoneStockDocument>,
    @InjectModel(Unit.name)
    private readonly unitModel: Model<UnitDocument>,
    @InjectModel(Requisition.name)
    private readonly requisitionModel: Model<RequisitionDocument>,
    @InjectModel(PurchaseOrder.name)
    private readonly purchaseOrderModel: Model<PurchaseOrderDocument>,
    @InjectModel(StockCount.name)
    private readonly stockCountModel: Model<StockCountDocument>,
    @InjectModel(Transfer.name)
    private readonly transferModel: Model<TransferDocument>,
    @InjectModel(Waste.name)
    private readonly wasteModel: Model<WasteDocument>,
    private readonly ingredientsService: IngredientsService,
    private readonly inventoryService: InventoryService,
    private readonly zonesService: ZonesService,
    private readonly auditLogsService: AuditLogsService,
    private readonly stockLotsService: StockLotsService,
  ) {}

  async change(
    dto: BaseUnitChangeDto,
    user: RequestUser,
  ): Promise<BaseUnitChangePlan> {
    const plan = await this.plan(dto, user);
    if (dto.dryRun) {
      return plan;
    }
    if (plan.blockers.length > 0) {
      const message = plan.blockers
        .map((blocker) => blocker.message)
        .join(' / ');
      const forbidden = plan.blockers.some(
        (blocker) =>
          blocker.code === 'NO_PERMISSION' || blocker.code === 'ZONE_SCOPE',
      );
      throw forbidden
        ? new ForbiddenException(message)
        : new BadRequestException(message);
    }
    const factor = plan.factor as number;
    const after = plan.after as BaseUnitChangeFields;
    const remark = `เปลี่ยนหน่วยหลัก ${plan.fromUnit.name} → ${plan.toUnit.name} (1 ${plan.fromUnit.name} = ${factor} ${plan.toUnit.name})`;

    await this.inventoryService.withTransaction(async (session) => {
      await this.ingredientsService.applyBaseUnitChange(
        plan.ingredient.id,
        plan.fromUnit.id,
        plan.toUnit.id,
        after,
        session,
      );
      await this.stockLotsService.scale(plan.ingredient.id, factor, session);
      // Re-read inside the transaction so a movement posted since the preview is converted too.
      const balances = await this.zoneStockModel
        .find({ ingredientId: plan.ingredient.id, quantity: { $gt: 0 } })
        .session(session)
        .lean();
      for (const balance of balances) {
        const target = roundQuantity(balance.quantity * factor);
        const delta = roundQuantity(target - balance.quantity);
        if (delta === 0) {
          continue;
        }
        const movement: MovementInput = {
          ingredientId: plan.ingredient.id,
          zoneId: balance.zoneId.toString(),
          quantity: Math.abs(delta),
          unit: plan.toUnit.code,
          movementType: delta > 0 ? 'UNIT_CHANGE_IN' : 'UNIT_CHANGE_OUT',
          referenceType: 'UNIT_CHANGE',
          referenceId: plan.ingredient.id,
          // A unit change moves no value: cost 0 keeps cost reports unchanged.
          unitCost: 0,
          performedBy: user.id,
          reason: 'เปลี่ยนหน่วยหลัก',
          remark,
          inputQuantity: balance.quantity,
          inputUnit: plan.fromUnit.code,
        };
        await (delta > 0
          ? this.inventoryService.increment(movement, session)
          : this.inventoryService.decrement(movement, session));
      }
    });

    await this.auditLogsService.log({
      userId: user.id,
      action: 'INGREDIENT_BASE_UNIT_CHANGED',
      entity: 'Ingredient',
      entityId: plan.ingredient.id,
      before: { baseUnit: plan.fromUnit.code, ...plan.before },
      after: { baseUnit: plan.toUnit.code, factor, ...after },
      remark,
    });
    return { ...plan, applied: true };
  }

  private async plan(
    dto: BaseUnitChangeDto,
    user: RequestUser,
  ): Promise<BaseUnitChangePlan> {
    const ingredient = await this.ingredientsService.findByIdWithUnit(
      dto.ingredientId,
    );
    const fromUnit = ingredient.baseUnitId;
    if (fromUnit._id.toString() === dto.newBaseUnitId) {
      throw new BadRequestException('หน่วยใหม่ต้องไม่ซ้ำกับหน่วยหลักเดิม');
    }
    const toUnit = await this.unitModel.findById(dto.newBaseUnitId).lean();
    if (!toUnit) {
      throw new NotFoundException('ไม่พบหน่วยนับนี้');
    }
    const conversions = ingredient.unitConversions ?? [];
    const suggestedFactor = suggestBaseUnitFactor(
      fromUnit,
      toUnit,
      conversions,
    );
    const factor = dto.factor ?? suggestedFactor;
    const before: BaseUnitChangeFields = {
      unitConversions: conversions.map((conversion) => ({
        unitId: conversion.unitId.toString(),
        factor: conversion.factor,
      })),
      defaultCost: ingredient.defaultCost,
      minimumStock: ingredient.minimumStock,
      maximumStock: ingredient.maximumStock,
      zoneMinimums: toZoneMinimums(ingredient.zoneMinimums),
    };

    const [balances, zones] = await Promise.all([
      this.zoneStockModel
        .find({ ingredientId: dto.ingredientId, quantity: { $gt: 0 } })
        .lean(),
      this.zonesService.findAll(),
    ]);
    const zoneNames = new Map(
      (zones as unknown as Array<{ _id: Types.ObjectId; name: string }>).map(
        (zone) => [zone._id.toString(), zone.name],
      ),
    );

    const blockers: BaseUnitChangeBlocker[] = [];
    if (factor === null) {
      blockers.push({
        code: 'FACTOR_REQUIRED',
        message: `กรุณาระบุว่า 1 ${fromUnit.name} = กี่ ${toUnit.name}`,
      });
    }
    if (toUnit.status !== 'ACTIVE') {
      blockers.push({
        code: 'UNIT_INACTIVE',
        message: `หน่วย ${toUnit.name} ถูกปิดใช้งานอยู่`,
      });
    }
    if (balances.length > 0) {
      if (!user.permissions.includes(PERMISSION_CODES.INVENTORY_ADJUST)) {
        blockers.push({
          code: 'NO_PERMISSION',
          message:
            'วัตถุดิบนี้มีสต๊อกอยู่ ต้องมีสิทธิ์ปรับปรุงสต๊อกจึงจะเปลี่ยนหน่วยหลักได้',
        });
      }
      const outOfScope = user.isSuperScope
        ? []
        : balances.filter(
            (balance) => !user.zoneIds.includes(balance.zoneId.toString()),
          );
      if (outOfScope.length > 0) {
        blockers.push({
          code: 'ZONE_SCOPE',
          message: `คุณไม่มีสิทธิ์ในโซนที่มีสต๊อกของวัตถุดิบนี้: ${outOfScope
            .map((balance) => zoneNames.get(balance.zoneId.toString()) ?? '-')
            .join(', ')}`,
        });
      }
    }
    blockers.push(...(await this.findOpenDocuments(dto.ingredientId)));

    return {
      ingredient: {
        id: ingredient._id.toString(),
        code: ingredient.code,
        name: ingredient.name,
      },
      fromUnit: summarize(fromUnit),
      toUnit: summarize(toUnit),
      suggestedFactor,
      factor,
      zones: balances.map((balance) => ({
        zoneId: balance.zoneId.toString(),
        zoneName: zoneNames.get(balance.zoneId.toString()) ?? '-',
        before: balance.quantity,
        after:
          factor === null ? null : roundQuantity(balance.quantity * factor),
      })),
      before,
      after:
        factor === null
          ? null
          : convertIngredientToNewBase(
              {
                ...ingredient,
                // findByIdWithUnit populates baseUnitId; the util needs its id.
                baseUnitId: fromUnit._id,
                unitConversions: conversions,
              },
              dto.newBaseUnitId,
              factor,
            ),
      blockers,
      applied: false,
    };
  }

  /** Documents that store quantities in the current base unit and have not moved stock yet. */
  private async findOpenDocuments(
    ingredientId: string,
  ): Promise<BaseUnitChangeBlocker[]> {
    const id = new Types.ObjectId(ingredientId);
    const [requisitions, purchaseOrders, stockCounts, waste, transfers] =
      await Promise.all([
        this.requisitionModel
          .find({ 'items.ingredientId': id, status: { $in: OPEN_REQUISITION } })
          .select('code')
          .lean(),
        this.purchaseOrderModel
          .find({
            'items.ingredientId': id,
            status: { $in: OPEN_PURCHASE_ORDER },
          })
          .select('code')
          .lean(),
        this.stockCountModel
          .find({ 'items.ingredientId': id, status: 'PENDING_APPROVAL' })
          .select('code')
          .lean(),
        this.wasteModel
          .find({ ingredientId: id, status: 'PENDING_APPROVAL' })
          .select('code')
          .lean(),
        this.transferModel.countDocuments({
          'items.ingredientId': id,
          status: 'PENDING',
        }),
      ]);
    const groups: Array<[string, string[]]> = [
      ['ใบเบิกที่ยังไม่จ่ายครบ', requisitions.map((doc) => doc.code)],
      ['ใบสั่งซื้อที่ยังไม่รับของครบ', purchaseOrders.map((doc) => doc.code)],
      ['ใบตรวจนับที่รออนุมัติ', stockCounts.map((doc) => doc.code)],
      ['ของเสียที่รออนุมัติ', waste.map((doc) => doc.code)],
    ];
    const blockers: BaseUnitChangeBlocker[] = groups
      .filter(([, codes]) => codes.length > 0)
      .map(([label, codes]) => ({
        code: 'OPEN_DOCUMENTS',
        message: `มี${label} ${codes.length} ใบ (${codes.join(', ')}) ให้ปิดหรือยกเลิกก่อน`,
      }));
    if (transfers > 0) {
      blockers.push({
        code: 'OPEN_DOCUMENTS',
        message: `มีรายการโอนที่ยังไม่เสร็จ ${transfers} รายการ ให้ปิดหรือยกเลิกก่อน`,
      });
    }
    return blockers;
  }
}

function summarize(unit: {
  _id: { toString(): string };
  code: string;
  name: string;
}): UnitSummary {
  return { id: unit._id.toString(), code: unit.code, name: unit.name };
}
