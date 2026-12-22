import { createWithCode } from '../common/utils/document-code.util';
import { round4 } from '../common/utils/number.util';
import { round2 } from '../common/utils/number.util';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter } from 'mongoose';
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

@Injectable()
export class ProductionService {
  constructor(
    @InjectModel(ProductionBatch.name)
    private readonly batchModel: Model<ProductionBatchDocument>,
    private readonly ingredientsService: IngredientsService,
    private readonly inventoryService: InventoryService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  findAll(filter: FindProductionFilter): Promise<ProductionBatch[]> {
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
        { 'outputs.ingredientId': filter.ingredientId },
      ];
    }
    const createdAt = buildDateRangeQuery(filter.dateFrom, filter.dateTo);
    if (createdAt) {
      query.createdAt = createdAt;
    }
    return this.batchModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(300)
      .lean();
  }

  async findById(id: string): Promise<ProductionBatch> {
    const batch = await this.batchModel.findById(id).lean();
    if (!batch) {
      throw new NotFoundException('ไม่พบรายการแปรรูปนี้');
    }
    return batch;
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

    const inputLine = toLine(input, inputUnitCost, null);
    const outputLines = outputs.map((output, index) =>
      toLine(
        output,
        outputUnitCosts[index],
        dto.outputs[index].portionWeight ?? null,
      ),
    );

    const batch = await createWithCode({
      prefix: 'PRD',
      count: (code) => this.batchModel.countDocuments({ code }),
      create: (code) =>
        this.inventoryService.withTransaction(async (session) => {
          const [doc] = await this.batchModel.create(
            [
              {
                code,
                zoneId: dto.zoneId,
                input: inputLine,
                outputs: outputLines,
                wasteQuantity: dto.wasteQuantity ?? null,
                yieldPercent: computeYield(input, outputs, dto),
                totalCost,
                performedBy: userId,
                remark: dto.remark?.trim() || null,
              },
            ],
            { session },
          );
          const referenceId = doc._id.toString();
          await this.inventoryService.decrement(
            {
              ingredientId: dto.inputIngredientId,
              zoneId: dto.zoneId,
              quantity: inputLine.quantity,
              unit: inputLine.unit,
              movementType: 'PRODUCTION_OUT',
              referenceType: 'PRODUCTION',
              referenceId,
              unitCost: inputLine.unitCost,
              performedBy: userId,
              inputQuantity: inputLine.inputQuantity,
              inputUnit: inputLine.inputUnit,
              remark: code,
            },
            session,
          );
          for (const line of outputLines) {
            await this.inventoryService.increment(
              {
                ingredientId: line.ingredientId.toString(),
                zoneId: dto.zoneId,
                quantity: line.quantity,
                unit: line.unit,
                movementType: 'PRODUCTION_IN',
                referenceType: 'PRODUCTION',
                referenceId,
                unitCost: line.unitCost,
                performedBy: userId,
                inputQuantity: line.inputQuantity,
                inputUnit: line.inputUnit,
                remark: code,
              },
              session,
            );
          }
          return doc.toObject();
        }),
      conflictMessage: 'ไม่สามารถสร้างเลขที่รายการแปรรูปได้ กรุณาลองใหม่',
    });

    if (dto.updateDefaultCost) {
      for (const line of outputLines) {
        await this.ingredientsService.update(line.ingredientId.toString(), {
          // Cost per base unit can be tiny (e.g. per gram), so keep 4 decimals.
          defaultCost: round4(line.unitCost),
        });
      }
    }
    await this.auditLogsService.log({
      userId,
      action: 'PRODUCTION_CREATED',
      entity: 'ProductionBatch',
      entityId: batch._id.toString(),
      after: {
        code: batch.code,
        zoneId: batch.zoneId,
        input: batch.input,
        outputs: batch.outputs,
        updateDefaultCost: !!dto.updateDefaultCost,
      },
    });
    return batch;
  }
}

function toLine(
  resolved: ResolvedQuantity,
  unitCost: number,
  portionWeight: number | null,
): ProductionLine {
  return {
    ingredientId: resolved.ingredient._id,
    quantity: resolved.baseQuantity,
    unit: resolved.baseUnit,
    inputQuantity: resolved.inputQuantity,
    inputUnit: resolved.inputUnit,
    portionWeight,
    unitCost,
    totalCost: round2(unitCost * resolved.baseQuantity),
  };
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
