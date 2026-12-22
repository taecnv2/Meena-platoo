import { BadRequestException, Injectable } from '@nestjs/common';
import { round2, round4 } from '../common/utils/number.util';
import {
  IngredientsService,
  type ResolvedQuantity,
} from '../ingredients/ingredients.service';
import { roundQuantity } from '../ingredients/unit-conversion.util';
import { InventoryService } from '../inventory/inventory.service';
import type { CreatePrepBatchDto } from './dto/prep-recipe.dto';
import { PrepRecipesService } from './prep-recipes.service';
import { toLine } from './production-line.util';
import { ProductionService } from './production.service';
import type { ProductionBatch } from './schemas/production-batch.schema';

/** Making a prep recipe: several ingredients out, one prepared ingredient in. */
@Injectable()
export class PrepBatchesService {
  constructor(
    private readonly prepRecipesService: PrepRecipesService,
    private readonly productionService: ProductionService,
    private readonly ingredientsService: IngredientsService,
    private readonly inventoryService: InventoryService,
  ) {}

  async create(
    dto: CreatePrepBatchDto,
    userId: string,
  ): Promise<ProductionBatch> {
    const recipe = await this.prepRecipesService.findById(dto.prepRecipeId);
    if (recipe.status !== 'ACTIVE') {
      throw new BadRequestException('สูตรนี้ปิดใช้งานอยู่');
    }
    const outputId = recipe.ingredientId.toString();
    if (dto.lines.some((line) => line.ingredientId === outputId)) {
      throw new BadRequestException(
        'ของที่ทำได้ต้องไม่เป็นวัตถุดิบในรายการที่ใช้',
      );
    }

    const [output, ...inputs] = await this.ingredientsService.resolveQuantities(
      [
        {
          ingredientId: outputId,
          quantity: dto.outputQuantity,
          unitId: dto.outputUnitId,
        },
        ...dto.lines,
      ],
    );
    await this.assertEnough(dto.zoneId, inputs);

    // What the recipe says, to compare with what was used.
    const [standardOutput, ...standard] =
      await this.ingredientsService.resolveQuantities([
        {
          ingredientId: outputId,
          quantity: recipe.yieldQuantity,
          unitId: recipe.yieldUnitId.toString(),
        },
        ...recipe.lines.map((line) => ({
          ingredientId: line.ingredientId.toString(),
          quantity: line.quantity,
          unitId: line.unitId.toString(),
        })),
      ]);
    const expected = new Map(
      standard.map((row) => [
        row.ingredient._id.toString(),
        roundQuantity(row.baseQuantity * dto.batches),
      ]),
    );

    const inputLines = inputs.map((input) =>
      toLine(input, input.ingredient.defaultCost, {
        expectedQuantity: expected.get(input.ingredient._id.toString()) ?? null,
      }),
    );
    const totalCost = round2(
      inputs.reduce(
        (sum, input) => sum + input.ingredient.defaultCost * input.baseQuantity,
        0,
      ),
    );
    return this.productionService.saveBatch(
      {
        zoneId: dto.zoneId,
        prepRecipeId: recipe._id,
        inputs: inputLines,
        outputs: [
          toLine(output, round4(totalCost / output.baseQuantity), {
            expectedQuantity: roundQuantity(
              standardOutput.baseQuantity * dto.batches,
            ),
          }),
        ],
        wasteQuantity: null,
        yieldPercent: null,
        totalCost,
        remark: dto.remark?.trim() || null,
      },
      userId,
      { averagesCost: true },
    );
  }

  /** Names everything that is short at once; the stock write itself still refuses a shortage. */
  private async assertEnough(
    zoneId: string,
    inputs: ResolvedQuantity[],
  ): Promise<void> {
    const usable = await this.inventoryService.getUsableQuantities(zoneId);
    const short = inputs.flatMap(({ ingredient, baseQuantity }) => {
      const available = usable.get(ingredient._id.toString()) ?? 0;
      return available < baseQuantity
        ? [
            `${ingredient.name} (ต้องใช้ ${baseQuantity} มี ${available} ${ingredient.baseUnitId.name})`,
          ]
        : [];
    });
    if (short.length > 0) {
      throw new BadRequestException(`ของในโซนนี้ไม่พอ: ${short.join(', ')}`);
    }
  }
}
