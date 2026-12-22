import {
  type ConvertibleUnit,
  type IngredientConversion,
  resolveConversionFactor,
  roundQuantity,
} from './unit-conversion.util';

/**
 * Suggested "1 old base unit = k new base units" when an ingredient's base unit changes, or
 * null when the user has to supply it. Uses the same lookup as resolveQuantity (the new unit
 * is an existing pack conversion, or both are WEIGHT/VOLUME), inverted: that gives how many
 * old units one new unit is worth.
 */
export function suggestBaseUnitFactor(
  oldBase: ConvertibleUnit,
  newBase: ConvertibleUnit,
  conversions: IngredientConversion[],
): number | null {
  const oldPerNew = resolveConversionFactor(oldBase, newBase, conversions);
  if (!oldPerNew || oldPerNew <= 0) {
    return null;
  }
  return 1 / oldPerNew;
}

export interface BaseUnitChangeFields {
  unitConversions: Array<{ unitId: string; factor: number }>;
  defaultCost: number;
  minimumStock: number;
  maximumStock: number;
  zoneMinimums: Array<{ zoneId: string; quantity: number }>;
}

/**
 * Re-expresses every base-unit-relative field of an ingredient in the new base unit, where
 * 1 old base = `factor` new base: pack conversions are rescaled (1 ลัง = 1 old -> 12 new), the
 * old base becomes a pack of the new one, the new base drops out of the list, the cost per
 * unit is divided and the min/max levels multiplied.
 */
export function convertIngredientToNewBase(
  ingredient: {
    baseUnitId: { toString(): string };
    unitConversions?: IngredientConversion[];
    defaultCost: number;
    minimumStock: number;
    maximumStock: number;
    zoneMinimums?: Array<{
      zoneId: { toString(): string };
      quantity: number;
    }>;
  },
  newBaseUnitId: string,
  factor: number,
): BaseUnitChangeFields {
  const oldBaseUnitId = ingredient.baseUnitId.toString();
  const unitConversions = (ingredient.unitConversions ?? [])
    .filter((conversion) => {
      const unitId = conversion.unitId.toString();
      return unitId !== newBaseUnitId && unitId !== oldBaseUnitId;
    })
    .map((conversion) => ({
      unitId: conversion.unitId.toString(),
      factor: roundFactor(conversion.factor * factor),
    }))
    .filter((conversion) => conversion.factor > 0);
  unitConversions.unshift({
    unitId: oldBaseUnitId,
    factor: roundFactor(factor),
  });
  return {
    unitConversions,
    defaultCost: roundCost(ingredient.defaultCost / factor),
    minimumStock: roundQuantity(ingredient.minimumStock * factor),
    maximumStock: roundQuantity(ingredient.maximumStock * factor),
    zoneMinimums: (ingredient.zoneMinimums ?? []).map((row) => ({
      zoneId: row.zoneId.toString(),
      quantity: roundQuantity(row.quantity * factor),
    })),
  };
}

/** Pack factors keep 9 decimals: 1 ขวด = 1/12 ลัง stays exact enough that 12 ขวด reads as 1 ลัง. */
function roundFactor(value: number): number {
  return Math.round(value * 1_000_000_000) / 1_000_000_000;
}

function roundCost(value: number): number {
  return Math.round(value * 10000) / 10000;
}
