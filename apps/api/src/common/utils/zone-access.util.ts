import { Types } from 'mongoose';
import type { RequestUser } from '../types/authenticated-request';

/**
 * The zones a request covers: the one it names (already checked by @ZoneScope), else every zone
 * the user has. undefined = the whole restaurant.
 */
export function resolveZoneIds(
  user: RequestUser,
  zoneId?: string,
): string[] | undefined {
  if (zoneId) {
    return [zoneId];
  }
  return user.isSuperScope ? undefined : user.zoneIds;
}

/** An aggregation filter for `field`; matches everything when there is no restriction. */
export function inZones(
  zoneIds: string[] | undefined,
  field = 'zoneId',
): Record<string, { $in: Types.ObjectId[] }> {
  return zoneIds
    ? { [field]: { $in: zoneIds.map((id) => new Types.ObjectId(id)) } }
    : {};
}
