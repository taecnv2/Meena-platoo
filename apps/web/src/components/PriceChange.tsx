import { Badge } from './Badge'

/** How a price compares with an earlier one; nothing when either is missing. */
export function PriceChange({ current, previous }: { current: number | undefined; previous: number | null }) {
  if (!current || !previous) {
    return null
  }
  const percent = ((current - previous) / previous) * 100
  if (Math.abs(percent) < 0.05) {
    return <Badge>เท่าเดิม</Badge>
  }
  return percent > 0 ? (
    <Badge color="danger">แพงขึ้น {percent.toFixed(1)}%</Badge>
  ) : (
    <Badge color="success">ถูกลง {Math.abs(percent).toFixed(1)}%</Badge>
  )
}
