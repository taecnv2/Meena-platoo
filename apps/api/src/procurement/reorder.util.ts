import { roundQuantity } from '../ingredients/unit-conversion.util';

/** Goods running out this many days after a delivery could arrive are worth ordering today. */
const URGENT_MARGIN_DAYS = 2;

export interface ReorderInput {
  /** Usable stock in the whole restaurant (expired goods excluded), base unit. */
  onHand: number;
  /** Ordered but not delivered yet, base unit. */
  incoming: number;
  dailyUsage: number;
  minimumStock: number;
  leadTimeDays: number;
  /** Null when the goods don't expire. */
  shelfLifeDays: number | null;
  /** How many days the order should last after it arrives. */
  days: number;
  /** 1 order unit = `packFactor` base units. */
  packFactor: number;
}

export interface ReorderPlan {
  /** In order units; 0 = nothing to order. */
  quantity: number;
  daysLeft: number | null;
  isUrgent: boolean;
  /** The quantity was held back so the goods are used before they expire. */
  isCappedByShelfLife: boolean;
}

export function planReorder(input: ReorderInput): ReorderPlan {
  const available = input.onHand + input.incoming;
  const wantedDays = input.days + input.leadTimeDays;
  const isCappedByShelfLife =
    input.shelfLifeDays !== null &&
    input.dailyUsage > 0 &&
    input.shelfLifeDays < wantedDays;
  const coverDays = isCappedByShelfLife
    ? (input.shelfLifeDays as number)
    : wantedDays;
  const target = Math.max(input.dailyUsage * coverDays, input.minimumStock);
  const daysLeft =
    input.dailyUsage > 0
      ? Math.floor(roundQuantity(available / input.dailyUsage))
      : null;
  const isBelowMinimum =
    input.minimumStock > 0 && available <= input.minimumStock;
  const quantity = roundUpToOrder(
    roundQuantity(target - available),
    input.packFactor,
  );
  return {
    quantity,
    daysLeft,
    isUrgent:
      quantity > 0 &&
      (isBelowMinimum ||
        (daysLeft !== null &&
          daysLeft <= input.leadTimeDays + URGENT_MARGIN_DAYS)),
    isCappedByShelfLife: isCappedByShelfLife && quantity > 0,
  };
}

/** Whole packs or units, except tiny needs of loose goods, which go up to the next 0.1. */
function roundUpToOrder(need: number, packFactor: number): number {
  if (need <= 0) {
    return 0;
  }
  const units = roundQuantity(need / packFactor);
  if (packFactor === 1 && units < 1) {
    return Math.ceil(units * 10) / 10;
  }
  return Math.ceil(units);
}
