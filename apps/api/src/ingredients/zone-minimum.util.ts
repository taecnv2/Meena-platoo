interface StoredZoneMinimum {
  zoneId: { toString(): string };
  quantity: number;
}

export interface ZoneMinimumValue {
  zoneId: string;
  quantity: number;
}

/** Ingredients saved before zones had minimums carry no list. */
export function toZoneMinimums(
  rows: StoredZoneMinimum[] | undefined,
): ZoneMinimumValue[] {
  return (rows ?? []).map((row) => ({
    zoneId: row.zoneId.toString(),
    quantity: row.quantity,
  }));
}

/** 0 = this zone has no minimum of its own. */
export function zoneMinimumOf(
  ingredient: { zoneMinimums?: StoredZoneMinimum[] },
  zoneId: string,
): number {
  return (
    ingredient.zoneMinimums?.find((row) => row.zoneId.toString() === zoneId)
      ?.quantity ?? 0
  );
}
