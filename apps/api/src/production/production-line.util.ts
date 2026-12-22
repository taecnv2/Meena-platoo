import { round2 } from '../common/utils/number.util';
import type { ResolvedQuantity } from '../ingredients/ingredients.service';
import type {
  ProductionBatch,
  ProductionLine,
} from './schemas/production-batch.schema';

export function toLine(
  resolved: ResolvedQuantity,
  unitCost: number,
  extra: { portionWeight?: number | null; expectedQuantity?: number | null },
): ProductionLine {
  return {
    ingredientId: resolved.ingredient._id,
    quantity: resolved.baseQuantity,
    unit: resolved.baseUnit,
    inputQuantity: resolved.inputQuantity,
    inputUnit: resolved.inputUnit,
    portionWeight: extra.portionWeight ?? null,
    expectedQuantity: extra.expectedQuantity ?? null,
    unitCost,
    totalCost: round2(unitCost * resolved.baseQuantity),
  };
}

/** Batches from before prep recipes have one raw ingredient and no `inputs`. */
export function withInputs<T extends ProductionBatch>(batch: T): T {
  return batch.inputs?.length ? batch : { ...batch, inputs: [batch.input] };
}
