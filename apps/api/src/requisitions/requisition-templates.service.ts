import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { IngredientsService } from '../ingredients/ingredients.service';
import { SaveRequisitionTemplateDto } from './dto/save-requisition-template.dto';
import {
  RequisitionTemplate,
  RequisitionTemplateDocument,
} from './schemas/requisition-template.schema';

@Injectable()
export class RequisitionTemplatesService {
  constructor(
    @InjectModel(RequisitionTemplate.name)
    private readonly templateModel: Model<RequisitionTemplateDocument>,
    private readonly ingredientsService: IngredientsService,
  ) {}

  findAll(zoneIds?: string[]): Promise<RequisitionTemplate[]> {
    return this.templateModel
      .find(zoneIds ? { toZoneId: { $in: zoneIds } } : {})
      .sort({ name: 1 })
      .lean();
  }

  async findZoneIdById(id: string): Promise<string> {
    const template = await this.templateModel
      .findById(id)
      .select('toZoneId')
      .lean();
    if (!template) {
      throw new NotFoundException('ไม่พบชุดเบิกนี้');
    }
    return template.toZoneId.toString();
  }

  /** Saving under a name the zone already uses replaces that set. */
  async save(
    dto: SaveRequisitionTemplateDto,
    userId: string,
  ): Promise<RequisitionTemplate> {
    // Same unit check as a real requisition, so a saved set can always be submitted.
    await this.ingredientsService.resolveQuantities(
      dto.items.map(({ ingredientId, requestedQuantity, unitId }) => ({
        ingredientId,
        quantity: requestedQuantity,
        unitId,
      })),
    );
    return this.templateModel
      .findOneAndUpdate(
        { toZoneId: dto.toZoneId, name: dto.name.trim() },
        {
          $set: {
            fromZoneId: dto.fromZoneId,
            items: dto.items.map((item) => ({
              ingredientId: item.ingredientId,
              quantity: item.requestedQuantity,
              unitId: item.unitId ?? null,
            })),
            createdBy: userId,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean();
  }

  async remove(id: string): Promise<{ deleted: true }> {
    await this.templateModel.deleteOne({ _id: id });
    return { deleted: true };
  }
}
