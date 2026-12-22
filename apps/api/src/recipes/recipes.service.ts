import { isDuplicateKeyError } from '../common/utils/mongo-error.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import type { ConvertibleUnit } from '../ingredients/unit-conversion.util';
import { StockSettingsService } from '../stock-settings/stock-settings.service';
import { UnitsService } from '../units/units.service';
import { ZonesService } from '../zones/zones.service';
import type { SaveRecipeDto } from './dto/recipe.dto';
import { nameKey } from './name-key.util';
import {
  costLines,
  costPercent,
  priceForTarget,
  sumCost,
  type CostContext,
  type CostedLine,
  type CostIngredient,
} from './recipe-cost.util';
import { Recipe, RecipeDocument } from './schemas/recipe.schema';

type RecipeWithId = Recipe & { _id: Types.ObjectId };

export interface RecipeView {
  _id: string;
  name: string;
  sellingPrice: number;
  zoneId: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  lines: CostedLine[];
  cost: number;
  costPercent: number | null;
  /** Set when the dish costs more than the target allows. */
  suggestedPrice: number | null;
  /** An ingredient has no price yet, or its unit no longer converts: the cost is understated. */
  isCostIncomplete: boolean;
}

export interface RecipeList {
  foodCostTargetPercent: number;
  recipes: RecipeView[];
}

@Injectable()
export class RecipesService {
  constructor(
    @InjectModel(Recipe.name)
    private readonly recipeModel: Model<RecipeDocument>,
    private readonly ingredientsService: IngredientsService,
    private readonly unitsService: UnitsService,
    private readonly zonesService: ZonesService,
    private readonly stockSettingsService: StockSettingsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async findAll(): Promise<RecipeList> {
    const [recipes, context, { foodCostTargetPercent }] = await Promise.all([
      this.recipeModel.find().sort({ name: 1 }).lean(),
      this.loadCostContext(),
      this.stockSettingsService.get(),
    ]);
    return {
      foodCostTargetPercent,
      recipes: recipes.map((recipe) =>
        toView(recipe, context, foodCostTargetPercent),
      ),
    };
  }

  async loadCostContext(): Promise<CostContext> {
    const [ingredients, units] = await Promise.all([
      this.ingredientsService.findAll() as Promise<unknown>,
      this.unitsService.findAll() as Promise<unknown>,
    ]);
    return {
      ingredients: new Map(
        (ingredients as CostIngredient[]).map((row) => [
          row._id.toString(),
          row,
        ]),
      ),
      units: new Map(
        (units as ConvertibleUnit[]).map((row) => [row._id.toString(), row]),
      ),
    };
  }

  async create(dto: SaveRecipeDto, userId: string): Promise<RecipeView> {
    const fields = await this.validate(dto);
    const created = await this.guardDuplicate(() =>
      this.recipeModel.create({ ...fields, status: dto.status ?? 'ACTIVE' }),
    );
    await this.auditLogsService.log({
      userId,
      action: 'RECIPE_CREATED',
      entity: 'Recipe',
      entityId: created._id.toString(),
      after: { ...fields },
    });
    return this.view(created.toObject());
  }

  async update(
    id: string,
    dto: SaveRecipeDto,
    userId: string,
  ): Promise<RecipeView> {
    const fields = await this.validate(dto);
    const before = await this.guardDuplicate(() =>
      this.recipeModel
        .findOneAndUpdate(
          { _id: id },
          { $set: { ...fields, ...(dto.status && { status: dto.status }) } },
          { returnDocument: 'before' },
        )
        .lean(),
    );
    if (!before) {
      throw new NotFoundException('ไม่พบสูตรนี้');
    }
    await this.auditLogsService.log({
      userId,
      action: 'RECIPE_UPDATED',
      entity: 'Recipe',
      entityId: id,
      before: {
        name: before.name,
        sellingPrice: before.sellingPrice,
        zoneId: before.zoneId,
        lines: before.lines,
        status: before.status,
      },
      after: { ...fields, status: dto.status ?? before.status },
    });
    return this.view({
      ...before,
      ...fields,
      status: dto.status ?? before.status,
    });
  }

  async setTarget(
    foodCostTargetPercent: number,
    userId: string,
  ): Promise<{ foodCostTargetPercent: number }> {
    const before = await this.stockSettingsService.get();
    await this.stockSettingsService.update({ foodCostTargetPercent });
    await this.auditLogsService.log({
      userId,
      action: 'STOCK_SETTINGS_UPDATED',
      entity: 'StockSettings',
      before: { foodCostTargetPercent: before.foodCostTargetPercent },
      after: { foodCostTargetPercent },
    });
    return { foodCostTargetPercent };
  }

  private async view(recipe: RecipeWithId): Promise<RecipeView> {
    const [context, { foodCostTargetPercent }] = await Promise.all([
      this.loadCostContext(),
      this.stockSettingsService.get(),
    ]);
    return toView(recipe, context, foodCostTargetPercent);
  }

  private async validate(dto: SaveRecipeDto) {
    const context = await this.loadCostContext();
    if (dto.zoneId) {
      await this.zonesService.findById(dto.zoneId);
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
      name: dto.name,
      nameKey: nameKey(dto.name),
      sellingPrice: dto.sellingPrice,
      zoneId: dto.zoneId ? new Types.ObjectId(dto.zoneId) : null,
      lines: dto.lines.map((line) => ({
        ingredientId: new Types.ObjectId(line.ingredientId),
        quantity: line.quantity,
        unitId: new Types.ObjectId(line.unitId),
      })),
    };
  }

  private async guardDuplicate<T>(save: () => Promise<T>): Promise<T> {
    try {
      return await save();
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictException(
          'มีเมนูชื่อนี้อยู่แล้ว (อาจถูกปิดใช้งานอยู่)',
        );
      }
      throw error;
    }
  }
}

export function toView(
  recipe: RecipeWithId,
  context: CostContext,
  targetPercent: number,
): RecipeView {
  const lines = costLines(recipe.lines, context);
  const cost = sumCost(lines);
  const percent = costPercent(cost, recipe.sellingPrice);
  return {
    _id: recipe._id.toString(),
    name: recipe.name,
    sellingPrice: recipe.sellingPrice,
    zoneId: recipe.zoneId?.toString() ?? null,
    status: recipe.status,
    lines,
    cost,
    costPercent: percent,
    suggestedPrice:
      cost > 0 && (percent === null || percent > targetPercent)
        ? priceForTarget(cost, targetPercent)
        : null,
    isCostIncomplete: lines.some((line) => !line.unitCost),
  };
}
