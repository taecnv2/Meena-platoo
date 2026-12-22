import {
  resolveConversionFactor,
  type ConvertibleUnit,
  type IngredientConversion,
} from '../ingredients/unit-conversion.util';

interface Id {
  toString(): string;
}

export interface CostIngredient {
  _id: Id;
  name: string;
  baseUnitId: Id;
  unitConversions?: IngredientConversion[];
  defaultCost: number;
}

/** Everything needed to cost any recipe without another query. */
export interface CostContext {
  ingredients: Map<string, CostIngredient>;
  units: Map<string, ConvertibleUnit>;
}

export interface CostedLine {
  ingredientId: string;
  quantity: number;
  unitId: string;
  /** Per serving, in the ingredient's base unit; null when the unit no longer converts. */
  baseQuantity: number | null;
  baseUnit: string | null;
  /** Price of one `unitId`. */
  unitCost: number | null;
  cost: number;
}

/** Costs one serving from today's average ingredient prices. */
export function costLines(
  lines: Array<{ ingredientId: Id; quantity: number; unitId: Id }>,
  context: CostContext,
): CostedLine[] {
  return lines.map((line) => {
    const ingredientId = line.ingredientId.toString();
    const unitId = line.unitId.toString();
    const ingredient = context.ingredients.get(ingredientId);
    const base = ingredient
      ? context.units.get(ingredient.baseUnitId.toString())
      : undefined;
    const unit = context.units.get(unitId);
    const factor =
      ingredient && base && unit
        ? resolveConversionFactor(base, unit, ingredient.unitConversions ?? [])
        : null;
    if (!ingredient || !base || factor === null) {
      return {
        ingredientId,
        quantity: line.quantity,
        unitId,
        baseQuantity: null,
        baseUnit: base?.code ?? null,
        unitCost: null,
        cost: 0,
      };
    }
    const unitCost = ingredient.defaultCost * factor;
    return {
      ingredientId,
      quantity: line.quantity,
      unitId,
      baseQuantity: line.quantity * factor,
      baseUnit: base.code,
      unitCost,
      cost: unitCost * line.quantity,
    };
  });
}

export function sumCost(lines: Array<{ cost: number }>): number {
  return round2(lines.reduce((sum, line) => sum + line.cost, 0));
}

/** Ingredient cost as % of price, one decimal; null when the dish has no price. */
export function costPercent(cost: number, price: number): number | null {
  return price > 0 ? Math.round((cost / price) * 1000) / 10 : null;
}

/** Selling price that meets the target, rounded up to the next 5 baht. */
export function priceForTarget(cost: number, targetPercent: number): number {
  // The epsilon keeps an exact 100.00 from becoming 105 through float noise.
  return Math.ceil(cost / (targetPercent / 100) / 5 - 1e-9) * 5;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
