import { roundQuantity } from '../ingredients/unit-conversion.util';
import {
  IN_MOVEMENT_TYPES,
  type MovementType,
} from '../stock-movements/schemas/stock-movement.schema';

/**
 * What was left in the zone after each movement. Movements don't store it, so it is walked back
 * from today's balance; `movements` must be newest first and complete for the zones they name.
 */
export function withBalances<
  T extends { zoneId: string; movementType: MovementType; quantity: number },
>(
  movements: T[],
  balances: Map<string, number>,
): Array<T & { balanceAfter: number }> {
  const current = new Map(balances);
  return movements.map((movement) => {
    const balanceAfter = current.get(movement.zoneId) ?? 0;
    const sign = IN_MOVEMENT_TYPES.includes(movement.movementType) ? 1 : -1;
    current.set(
      movement.zoneId,
      roundQuantity(balanceAfter - sign * movement.quantity),
    );
    return { ...movement, balanceAfter: roundQuantity(balanceAfter) };
  });
}
