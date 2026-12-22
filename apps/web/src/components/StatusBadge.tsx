import { Badge } from './Badge'

/** ใช้งาน / ปิดใช้งาน, for anything that can be switched off. */
export function StatusBadge({ status }: { status: 'ACTIVE' | 'INACTIVE' }) {
  return status === 'ACTIVE' ? <Badge color="success">ใช้งาน</Badge> : <Badge color="gray">ปิดใช้งาน</Badge>
}
