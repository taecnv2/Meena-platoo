import { Model, Types } from 'mongoose';
import { BUSINESS_TIME_ZONE } from '../common/utils/business-date.util';
import type { IngredientDocument } from '../ingredients/schemas/ingredient.schema';
import type { MovementType } from '../stock-movements/schemas/stock-movement.schema';

/** Goods used or sold; a cancelled sales day is subtracted again (SIGNED_USAGE_COST). */
export const USAGE_MOVEMENT_TYPES: MovementType[] = [
  'STOCK_OUT',
  'AUTO_DEDUCTION',
  'AUTO_DEDUCTION_CANCEL',
];
export const COST_MOVEMENT_TYPES: MovementType[] = [
  ...USAGE_MOVEMENT_TYPES,
  'WASTE',
  'ADJUSTMENT_OUT',
];
const IS_CANCEL = { $eq: ['$movementType', 'AUTO_DEDUCTION_CANCEL'] };
/** The Thai calendar day a movement happened on. */
export const BUSINESS_DAY = {
  format: '%Y-%m-%d',
  date: '$createdAt',
  timezone: BUSINESS_TIME_ZONE,
};
export const SIGNED_USAGE_COST = {
  $cond: [IS_CANCEL, { $multiply: ['$totalCost', -1] }, '$totalCost'],
};
export const USAGE_TYPE_LABEL = {
  $cond: [IS_CANCEL, 'AUTO_DEDUCTION', '$movementType'],
};

/** Every ingredient's name and Thai base-unit name. */
export function findIngredientsWithUnit(model: Model<IngredientDocument>) {
  return model
    .find()
    .select('name baseUnitId')
    .populate<{ baseUnitId: { name: string } | null }>('baseUnitId', 'name')
    .lean();
}

export function toMap<T extends { _id: Types.ObjectId }>(
  rows: T[],
): Map<string, T> {
  return new Map(rows.map((row) => [row._id.toString(), row]));
}

export function toCountMap(
  rows: Array<{ _id: Types.ObjectId; count: number }>,
): Map<string, number> {
  return new Map(rows.map((row) => [row._id.toString(), row.count]));
}
