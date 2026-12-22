import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { isDuplicateKeyError } from '../common/utils/mongo-error.util';
import { round4 } from '../common/utils/number.util';
import { IngredientsService } from '../ingredients/ingredients.service';
import {
  costLines,
  sumCost,
  type CostContext,
  type CostedLine,
} from '../recipes/recipe-cost.util';
import { RecipesService } from '../recipes/recipes.service';
import type { SavePrepRecipeDto } from './dto/prep-recipe.dto';
import {
  PrepRecipe,
  type PrepRecipeDocument,
} from './schemas/prep-recipe.schema';

type PrepRecipeWithId = PrepRecipe & { _id: Types.ObjectId };

export interface PrepRecipeView {
  _id: string;
  /** What it makes. */
  ingredientId: string;
  yieldQuantity: number;
  yieldUnitId: string;
  method: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  lines: CostedLine[];
  /** One batch at today's prices. */
  cost: number;
  /** One `yieldUnitId` at today's prices. */
  costPerUnit: number;
  /** An ingredient has no price yet, or its unit no longer converts: the cost is understated. */
  isCostIncomplete: boolean;
}

/** One definition for the whole restaurant, like dish recipes. */
@Injectable()
export class PrepRecipesService {
  constructor(
    @InjectModel(PrepRecipe.name)
    private readonly prepRecipeModel: Model<PrepRecipeDocument>,
    private readonly recipesService: RecipesService,
    private readonly ingredientsService: IngredientsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async findAll(
    filter: { status?: 'ACTIVE' | 'INACTIVE' } = {},
  ): Promise<PrepRecipeView[]> {
    const [recipes, context] = await Promise.all([
      this.prepRecipeModel.find(filter).lean(),
      this.recipesService.loadCostContext(),
    ]);
    const nameOf = (recipe: PrepRecipe) =>
      context.ingredients.get(recipe.ingredientId.toString())?.name ?? '';
    return recipes
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'th'))
      .map((recipe) => toPrepView(recipe, context));
  }

  async findById(id: string): Promise<PrepRecipeWithId> {
    const recipe = await this.prepRecipeModel.findById(id).lean();
    if (!recipe) {
      throw new NotFoundException('ไม่พบสูตรของเตรียมนี้');
    }
    return recipe;
  }

  async create(
    dto: SavePrepRecipeDto,
    userId: string,
  ): Promise<PrepRecipeView> {
    const { fields, context } = await this.validate(dto);
    const created = await this.guardDuplicate(() =>
      this.prepRecipeModel.create({
        ...fields,
        status: dto.status ?? 'ACTIVE',
      }),
    );
    const view = toPrepView(created.toObject(), context);
    await this.fillMissingCost(view, context);
    await this.auditLogsService.log({
      userId,
      action: 'RECIPE_CREATED',
      entity: 'PrepRecipe',
      entityId: view._id,
      after: { ...fields },
    });
    return view;
  }

  async update(
    id: string,
    dto: SavePrepRecipeDto,
    userId: string,
  ): Promise<PrepRecipeView> {
    const { fields, context } = await this.validate(dto);
    const before = await this.guardDuplicate(() =>
      this.prepRecipeModel
        .findOneAndUpdate(
          { _id: id },
          { $set: { ...fields, ...(dto.status && { status: dto.status }) } },
          { returnDocument: 'before' },
        )
        .lean(),
    );
    if (!before) {
      throw new NotFoundException('ไม่พบสูตรของเตรียมนี้');
    }
    const status = dto.status ?? before.status;
    const view = toPrepView({ ...before, ...fields, status }, context);
    await this.fillMissingCost(view, context);
    await this.auditLogsService.log({
      userId,
      action: 'RECIPE_UPDATED',
      entity: 'PrepRecipe',
      entityId: id,
      before: {
        ingredientId: before.ingredientId,
        yieldQuantity: before.yieldQuantity,
        yieldUnitId: before.yieldUnitId,
        lines: before.lines,
        method: before.method,
        status: before.status,
      },
      after: { ...fields, status },
    });
    return view;
  }

  /**
   * Until the first batch is made nothing has priced the result, and dishes using it would look
   * free. Start from what the recipe costs; batches move the average from then on.
   */
  private async fillMissingCost(
    view: PrepRecipeView,
    context: CostContext,
  ): Promise<void> {
    const ingredient = context.ingredients.get(view.ingredientId);
    const { baseQuantity } = yieldOf(view, context);
    if (
      ingredient &&
      !ingredient.defaultCost &&
      baseQuantity &&
      view.cost > 0 &&
      !view.isCostIncomplete
    ) {
      await this.ingredientsService.update(view.ingredientId, {
        defaultCost: round4(view.cost / baseQuantity),
      });
    }
  }

  private async validate(dto: SavePrepRecipeDto) {
    const context = await this.recipesService.loadCostContext();
    const output = context.ingredients.get(dto.ingredientId);
    if (!output) {
      throw new BadRequestException('ไม่พบของที่ทำได้ในรายการวัตถุดิบ');
    }
    if (yieldOf(dto, context).baseQuantity === null) {
      throw new BadRequestException(
        `"${output.name}" ใช้หน่วยที่เลือกไม่ได้ กรุณาเลือกหน่วยใหม่`,
      );
    }
    if (dto.lines.some((line) => line.ingredientId === dto.ingredientId)) {
      throw new BadRequestException(
        'ของที่ทำได้ต้องไม่เป็นวัตถุดิบในสูตรของตัวเอง',
      );
    }
    for (const line of costLines(dto.lines, context)) {
      const ingredient = context.ingredients.get(line.ingredientId);
      if (!ingredient) {
        throw new BadRequestException('มีวัตถุดิบในสูตรที่ไม่มีในระบบ');
      }
      if (line.baseQuantity === null) {
        throw new BadRequestException(
          `"${ingredient.name}" ใช้หน่วยที่เลือกไม่ได้ กรุณาเลือกหน่วยใหม่`,
        );
      }
    }
    return {
      context,
      fields: {
        ingredientId: new Types.ObjectId(dto.ingredientId),
        yieldQuantity: dto.yieldQuantity,
        yieldUnitId: new Types.ObjectId(dto.yieldUnitId),
        method: dto.method || null,
        lines: dto.lines.map((line) => ({
          ingredientId: new Types.ObjectId(line.ingredientId),
          quantity: line.quantity,
          unitId: new Types.ObjectId(line.unitId),
        })),
      },
    };
  }

  private async guardDuplicate<T>(save: () => Promise<T>): Promise<T> {
    try {
      return await save();
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictException(
          'ของนี้มีสูตรอยู่แล้ว (อาจถูกปิดใช้งานอยู่) เปิดสูตรเดิมมาแก้แทน',
        );
      }
      throw error;
    }
  }
}

function yieldOf(
  recipe: {
    ingredientId: { toString(): string };
    yieldQuantity: number;
    yieldUnitId: { toString(): string };
  },
  context: CostContext,
): CostedLine {
  return costLines(
    [
      {
        ingredientId: recipe.ingredientId,
        quantity: recipe.yieldQuantity,
        unitId: recipe.yieldUnitId,
      },
    ],
    context,
  )[0];
}

export function toPrepView(
  recipe: PrepRecipeWithId,
  context: CostContext,
): PrepRecipeView {
  const lines = costLines(recipe.lines, context);
  const cost = sumCost(lines);
  return {
    _id: recipe._id.toString(),
    ingredientId: recipe.ingredientId.toString(),
    yieldQuantity: recipe.yieldQuantity,
    yieldUnitId: recipe.yieldUnitId.toString(),
    method: recipe.method ?? null,
    status: recipe.status,
    lines,
    cost,
    costPerUnit: round4(cost / recipe.yieldQuantity),
    isCostIncomplete: lines.some((line) => !line.unitCost),
  };
}
