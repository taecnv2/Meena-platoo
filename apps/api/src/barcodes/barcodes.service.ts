import { isDuplicateKeyError } from '../common/utils/mongo-error.util';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import type { CreateBarcodeDto } from './dto/create-barcode.dto';
import {
  IngredientBarcode,
  IngredientBarcodeDocument,
} from './schemas/ingredient-barcode.schema';

@Injectable()
export class BarcodesService {
  constructor(
    @InjectModel(IngredientBarcode.name)
    private readonly barcodeModel: Model<IngredientBarcodeDocument>,
    private readonly ingredientsService: IngredientsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  findAll(): Promise<IngredientBarcode[]> {
    return this.barcodeModel.find().sort({ createdAt: -1 }).lean();
  }

  async create(
    dto: CreateBarcodeDto,
    userId: string,
  ): Promise<IngredientBarcode> {
    // Throws a clear message when the ingredient can't be counted in this unit.
    const { ingredient } = await this.ingredientsService.resolveQuantity(
      dto.ingredientId,
      1,
      dto.unitId,
    );
    try {
      const created = await this.barcodeModel.create({
        code: dto.code,
        ingredientId: new Types.ObjectId(dto.ingredientId),
        unitId: new Types.ObjectId(dto.unitId),
      });
      await this.auditLogsService.log({
        userId,
        action: 'BARCODE_LINKED',
        entity: 'Ingredient',
        entityId: dto.ingredientId,
        after: { code: dto.code, name: ingredient.name, unitId: dto.unitId },
      });
      return created.toObject();
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
      const existing = await this.barcodeModel
        .findOne({ code: dto.code })
        .populate<{ ingredientId: { name: string } | null }>(
          'ingredientId',
          'name',
        )
        .lean();
      throw new ConflictException(
        `บาร์โค้ดนี้ผูกกับ "${existing?.ingredientId?.name ?? 'วัตถุดิบอื่น'}" อยู่แล้ว ต้องลบของเดิมก่อน`,
      );
    }
  }

  async remove(id: string, userId: string): Promise<{ deleted: true }> {
    const removed = await this.barcodeModel.findByIdAndDelete(id).lean();
    if (!removed) {
      throw new NotFoundException('ไม่พบบาร์โค้ดนี้');
    }
    await this.auditLogsService.log({
      userId,
      action: 'BARCODE_REMOVED',
      entity: 'Ingredient',
      entityId: removed.ingredientId.toString(),
      before: { code: removed.code, unitId: removed.unitId },
    });
    return { deleted: true };
  }
}
