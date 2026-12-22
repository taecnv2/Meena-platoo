/** Zones a user can reach, as shown in the user list. Mirrors the API's user export. */
export function describeZoneAccess(
  zoneIds: string[],
  role: { allZoneAccess: boolean } | undefined,
  zoneNames: Map<string, string>,
): { text: string; isMissing: boolean } {
  if (role?.allZoneAccess) {
    return { text: 'ทุกโซน', isMissing: false }
  }
  if (role && zoneIds.length === 0) {
    return { text: 'ยังไม่ได้กำหนดโซน', isMissing: true }
  }
  const names = zoneIds.flatMap((id) => zoneNames.get(id) ?? [])
  return { text: names.join(', ') || '-', isMissing: false }
}
