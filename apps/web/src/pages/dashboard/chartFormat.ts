export const ZONE_COLORS = ['#2563eb', '#7c3aed', '#0ea5e9', '#22c55e', '#f97316', '#eab308', '#64748b']

export function compactBaht(value: number): string {
  return `฿${new Intl.NumberFormat('th-TH', { notation: 'compact', maximumFractionDigits: 1 }).format(value)}`
}

export const shortDate = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short' })

/** Days the trend chart can cover. */
export const TREND_RANGES = [7, 14, 30, 90] as const
