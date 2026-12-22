/** 'ก, ข, ค และอีก 5 รายการ' -- names without repeats, cut to what fits in one message. */
export function joinNames(names: string[], limit: number): string {
  const unique = [...new Set(names)].filter(Boolean);
  const rest = unique.length - limit;
  const shown = unique.slice(0, limit).join(', ');
  return rest > 0 ? `${shown} และอีก ${rest} รายการ` : shown;
}
