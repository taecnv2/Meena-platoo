import { createWithCode } from '../common/utils/document-code.util';
import { round2, round4 } from '../common/utils/number.util';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PERMISSION_CODES } from '../common/constants/permissions';
import type { RequestUser } from '../common/types/authenticated-request';
import { buildDateRangeQuery } from '../common/utils/date-range.util';
import {
  IngredientsService,
  ResolvedQuantity,
} from '../ingredients/ingredients.service';
import { InventoryService } from '../inventory/inventory.service';
import { CreateProductionDto } from './dto/create-production.dto';
import { allocateProductionCost } from './production-cost.util';
import { toLine, withInputs } from './production-line.util';
import {
  ProductionBatch,
  ProductionBatchDocument,
  ProductionLine,
} from './schemas/production-batch.schema';

export interface FindProductionFilter {
  zoneId?: string;
  zoneIds?: string[];
  ingredientId?: string;
  dateFrom?: string;
  dateTo?: string;
}

/** Everything about a batch that is decided before its number is given out. */
export type ProductionDraft = Pick<
  ProductionBatch,
  | 'inputs'
  | 'outputs'
  | 'wasteQuantity'
  | 'yieldPercent'
  | 'totalCost'
  | 'remark'
> & { zoneId: string; prepRecipeId: Types.ObjectId | null };

@Injectable()
export class ProductionService {
  constructor(
    @InjectModel(ProductionBatch.name)
    private readonly batchModel: Model<ProductionBatchDocument>,
    private readonly ingredientsService: IngredientsService,
    private readonly inventoryService: InventoryService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async findAll(filter: FindProductionFilter): Promise<ProductionBatch[]> {
    const query: QueryFilter<ProductionBatchDocument> = {};
    if (filter.zoneIds) {
      // A requested zone narrows the user's own zones; it never widens them.
      query.zoneId = {
        $in: filter.zoneId
          ? filter.zoneIds.filter((zoneId) => zoneId === filter.zoneId)
          : filter.zoneIds,
      };
    } else if (filter.zoneId) {
      query.zoneId = filter.zoneId;
    }
    if (filter.ingredientId) {
      query.$or = [
        { 'input.ingredientId': filter.ingredientId },
        { 'inputs.ingredientId': filter.ingredientId },
        { 'outputs.ingredientId': filter.ingredientId },
      ];
    }
    const createdAt = buildDateRangeQuery(filter.dateFrom, filter.dateTo);
    if (createdAt) {
      query.createdAt = createdAt;
    }
    const batches = await this.batchModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(300)
      .lean();
    return batches.map(withInputs);
  }

  async findById(id: string): Promise<ProductionBatch> {
    const batch = await this.batchModel.findById(id).lean();
    if (!batch) {
      throw new NotFoundException('ไม่พบรายการแปรรูปนี้');
    }
    return withInputs(batch);
  }

  async findZoneIdById(id: string, field: string): Promise<string> {
    if (field !== 'zoneId') {
      throw new BadRequestException(
        `ProductionBatch has no zone field "${field}"`,
      );
    }
    const batch = await this.batchModel.findById(id).select('zoneId').lean();
    if (!batch) {
      throw new NotFoundException('ไม่พบรายการแปรรูปนี้');
    }
    return batch.zoneId.toString();
  }

  async create(
    dto: CreateProductionDto,
    user: Pick<RequestUser, 'id' | 'permissions'>,
  ): Promise<ProductionBatch> {
    const userId = user.id;
    // Standard costs are master data: only users allowed to edit ingredients may overwrite them.
    if (
      dto.updateDefaultCost &&
      !user.permissions.includes(PERMISSION_CODES.INGREDIENTS_UPDATE)
    ) {
      throw new ForbiddenException(
        'ไม่มีสิทธิ์แก้ไขต้นทุนมาตรฐาน (ต้องมีสิทธิ์แก้ไขวัตถุดิบ)',
      );
    }
    if (
      dto.outputs.some(
        (output) => output.ingredientId === dto.inputIngredientId,
      )
    ) {
      throw new BadRequestException(
        'สินค้าที่ได้ต้องไม่ใช่วัตถุดิบตัวเดียวกับวัตถุดิบตั้งต้น',
      );
    }

    const input = await this.ingredientsService.resolveQuantity(
      dto.inputIngredientId,
      dto.inputQuantity,
      dto.inputUnitId,
    );
    const outputs = await this.ingredientsService.resolveQuantities(
      dto.outputs,
    );

    const inputUnitCost =
      dto.inputUnitCost !== undefined
        ? dto.inputUnitCost / input.factor
        : input.ingredient.defaultCost;
    const totalCost = round2(inputUnitCost * input.baseQuantity);
    const outputUnitCosts = allocateProductionCost(
      totalCost,
      outputs.map((output, index) => ({
        baseQuantity: output.baseQuantity,
        inputQuantity: output.inputQuantity,
        portionWeight: dto.outputs[index].portionWeight,
      })),
    );

    const outputLines = outputs.map((output, index) =>
      toLine(output, outputUnitCosts[index], {
        portionWeight: dto.outputs[index].portionWeight,
      }),
    );
    const batch = await this.saveBatch(
      {
        zoneId: dto.zoneId,
        prepRecipeId: null,
        inputs: [toLine(input, inputUnitCost, {})],
        outputs: outputLines,
        wasteQuantity: dto.wasteQuantity ?? null,
        yieldPercent: computeYield(input, outputs, dto),
        totalCost,
        remark: dto.remark?.trim() || null,
      },
      userId,
      { updateDefaultCost: !!dto.updateDefaultCost },
    );

    if (dto.updateDefaultCost) {
      for (const line of outputLines) {
        await this.ingredientsService.update(line.ingredientId.toString(), {
          // Cost per base unit can be tiny (e.g. per gram), so keep 4 decimals.
          defaultCost: round4(line.unitCost),
        });
      }
    }
    return batch;
  }

  /**
   * Writes the batch and its stock movements in one transaction. `averagesCost` moves the
   * outputs' standard cost like a delivery does (prep recipes); `updateDefaultCost` only records
   * that the caller overwrites it.
   */
  async saveBatch(
    draft: ProductionDraft,
    userId: string,
    options: { averagesCost?: boolean; updateDefaultCost?: boolean } = {},
  ): Promise<ProductionBatch> {
    const batch = await createWithCode({
      prefix: 'PRD',
      count: (code) => this.batchModel.countDocuments({ code }),
      create: (code) =>
        this.inventoryService.withTransaction(async (session) => {
          const [doc] = await this.batchModel.create(
            [{ ...draft, code, input: draft.inputs[0], performedBy: userId }],
            { session },
          );
          const movementOf = (line: ProductionLine) => ({
            ingredientId: line.ingredientId.toString(),
            zoneId: draft.zoneId,
            quantity: line.quantity,
            unit: line.unit,
            referenceType: 'PRODUCTION' as const,
            referenceId: doc._id.toString(),
            unitCost: line.unitCost,
            performedBy: userId,
            inputQuantity: line.inputQuantity,
            inputUnit: line.inputUnit,
            remark: code,
          });
          for (const line of draft.inputs) {
            await this.inventoryService.decrement(
              { ...movementOf(line), movementType: 'PRODUCTION_OUT' },
              session,
            );
          }
          for (const line of draft.outputs) {
            const movement = {
              ...movementOf(line),
              movementType: 'PRODUCTION_IN' as const,
            };
            if (options.averagesCost) {
              await this.inventoryService.receiveProduced(movement, session);
            } else {
              await this.inventoryService.increment(movement, session);
            }
          }
          return doc.toObject();
        }),
      conflictMessage: 'ไม่สามารถสร้างเลขที่รายการแปรรูปได้ กรุณาลองใหม่',
    });
    await this.auditLogsService.log({
      userId,
      action: 'PRODUCTION_CREATED',
      entity: 'ProductionBatch',
      entityId: batch._id.toString(),
      after: {
        code: batch.code,
        zoneId: batch.zoneId,
        inputs: draft.inputs,
        outputs: draft.outputs,
        updateDefaultCost: !!options.updateDefaultCost,
      },
    });
    return batch;
  }
}

/** Output weight / input weight, only when the raw ingredient is weighed and every output has a portion weight. */
function computeYield(
  input: ResolvedQuantity,
  outputs: ResolvedQuantity[],
  dto: CreateProductionDto,
): number | null {
  const baseUnit = input.ingredient.baseUnitId;
  if (baseUnit.type !== 'WEIGHT' || !(baseUnit.conversionFactor > 0)) {
    return null;
  }
  if (!dto.outputs.every((output) => output.portionWeight)) {
    return null;
  }
  const inputKg = input.baseQuantity * baseUnit.conversionFactor;
  const outputKg = outputs.reduce(
    (sum, output, index) =>
      sum +
      (output.inputQuantity * (dto.outputs[index].portionWeight ?? 0)) / 1000,
    0,
  );
  return inputKg > 0 ? round2((outputKg / inputKg) * 100) : null;
}
