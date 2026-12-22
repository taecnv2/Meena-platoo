import { Types } from 'mongoose';
import { Ingredient } from '../../src/ingredients/schemas/ingredient.schema';
import { ZoneStock } from '../../src/inventory/schemas/zone-stock.schema';
import { StockMovement } from '../../src/stock-movements/schemas/stock-movement.schema';
import { Unit } from '../../src/units/schemas/unit.schema';
import { Zone } from '../../src/zones/schemas/zone.schema';
import type { TestApp } from './test-app';

let sequence = 0;
/** A short unique code, so fixtures of one file never collide on a unique index. */
export function nextCode(prefix: string): string {
  sequence += 1;
  return `${prefix}-${sequence}`;
}

export interface StockFixture {
  warehouseId: string;
  kitchenId: string;
  ingredientId: string;
  unitCode: string;
  /** Someone who acts; no user document is needed for movements. */
  userId: string;
}

/** One ingredient with `quantity` kg in the warehouse, and an empty kitchen. */
export async function createStock(
  { connection }: TestApp,
  quantity: number,
): Promise<StockFixture> {
  const unit = await connection
    .model<Unit>(Unit.name)
    .create({ code: nextCode('KG'), name: 'กก.', type: 'WEIGHT' });
  const zones = connection.model<Zone>(Zone.name);
  const warehouse =
    (await zones.findOne({ code: 'WAREHOUSE' })) ??
    (await zones.create({ name: 'คลัง', code: 'WAREHOUSE', type: 'STORAGE' }));
  const code = nextCode('KITCHEN');
  const kitchen = await zones.create({ name: code, code, type: 'KITCHEN' });
  const ingredient = await connection
    .model<Ingredient>(Ingredient.name)
    .create({
      code: nextCode('ING'),
      name: 'ปลาทู',
      categoryId: new Types.ObjectId(),
      baseUnitId: unit._id,
      defaultCost: 20,
    });
  await connection.model<ZoneStock>(ZoneStock.name).create({
    ingredientId: ingredient._id,
    zoneId: warehouse._id,
    quantity,
  });
  return {
    warehouseId: warehouse._id.toString(),
    kitchenId: kitchen._id.toString(),
    ingredientId: ingredient._id.toString(),
    unitCode: unit.code,
    userId: new Types.ObjectId().toString(),
  };
}

export async function stockOf(
  { connection }: TestApp,
  ingredientId: string,
  zoneId: string,
): Promise<number> {
  const row = await connection
    .model<ZoneStock>(ZoneStock.name)
    .findOne({ ingredientId, zoneId })
    .lean();
  return row?.quantity ?? 0;
}

export function countMovements(
  { connection }: TestApp,
  ingredientId: string,
  movementType: string,
): Promise<number> {
  return connection
    .model(StockMovement.name)
    .countDocuments({ ingredientId, movementType });
}
