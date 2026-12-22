import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { auditLogsApi, type AuditGroup } from '@/api/endpoints/auditLogs'
import { categoriesApi } from '@/api/endpoints/categories'
import { rolesApi } from '@/api/endpoints/roles'
import { usersApi } from '@/api/endpoints/users'
import { Badge } from '@/components/Badge'
import { ChipGroup } from '@/components/ChipGroup'
import { CompactTable } from '@/components/CompactTable'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { DateRangeFilter } from '@/components/DateRangeFilter'
import { PageHeader } from '@/components/PageHeader'
import { SectionCard } from '@/components/SectionCard'
import { Select } from '@/components/Select'
import { AUDIT_ACTION_LABEL } from '@/constants/labels'
import { PERMISSIONS } from '@/constants/permissions'
import { useIngredientNames, useSuppliers, useZones } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { useUserNames } from '@/hooks/useUserNames'
import { AUDIT_ACTIONS, type AuditAction, type AuditLog, type UserAccount } from '@/types/entities'
import { formatShortDateTime } from '@/utils/calendarDate'
import type { DateRangeValue } from '@/utils/dateRange'
import { describeAudit, type AuditDescription, type AuditNames } from './auditChanges'

const GROUPS: ReadonlyArray<{ value: AuditGroup | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'ทั้งหมด' },
  { value: 'PRICE', label: 'ราคาและขั้นต่ำ' },
  { value: 'STOCK', label: 'สต๊อก' },
  { value: 'USERS', label: 'ผู้ใช้และสิทธิ์' },
]
const DAY_MS = 24 * 60 * 60 * 1000
/** An account nobody has used for this long is worth closing. */
const UNUSED_DAYS = 30
const CHANGES_SHOWN = 4

interface AuditRow extends AuditDescription {
  log: AuditLog
}

export function AuditLogListPage() {
  const canViewUsers = usePermission(PERMISSIONS.USERS_READ)
  const canViewRoles = usePermission(PERMISSIONS.ROLES_READ)
  const canViewCategories = usePermission(PERMISSIONS.CATEGORIES_READ)
  const [group, setGroup] = useState<AuditGroup | 'ALL'>('ALL')
  const [actionFilter, setActionFilter] = useState<AuditAction | ''>('')
  const [dateRange, setDateRange] = useState<DateRangeValue>({ dateFrom: null, dateTo: null })

  const filter = {
    group: group === 'ALL' ? undefined : group,
    action: group === 'ALL' ? actionFilter || undefined : undefined,
    dateFrom: dateRange.dateFrom ?? undefined,
    dateTo: dateRange.dateTo ?? undefined,
  }
  const { data: auditLogs, isLoading, error, refetch } = useQuery({
    queryKey: ['audit-logs', filter],
    queryFn: () => auditLogsApi.list(filter),
  })

  const { byId: ingredientById, units, unitName } = useIngredientNames()
  const { byId: supplierById } = useSuppliers()
  const { byId: zoneById } = useZones()
  const userNames = useUserNames()
  const { data: users } = useQuery({ queryKey: ['users'], queryFn: usersApi.list, enabled: canViewUsers })
  const { data: roles } = useQuery({ queryKey: ['roles'], queryFn: rolesApi.list, enabled: canViewRoles })
  const { data: categories } = useQuery({ queryKey: ['categories'], queryFn: categoriesApi.list, enabled: canViewCategories })
  const roleById = useMemo(() => new Map((roles ?? []).map((row) => [row._id, row])), [roles])
  const categoryById = useMemo(() => new Map((categories ?? []).map((row) => [row._id, row.name])), [categories])
  // Entries name a unit by id or by code.
  const unitNames = useMemo(
    () => new Map((units ?? []).flatMap((row) => [[row._id, row.name] as const, [row.code, row.name] as const])),
    [units],
  )

  const names: AuditNames = {
    ingredient: (id) => ingredientById.get(id)?.name,
    ingredientUnit: (id) => unitName(id) || undefined,
    zone: (id) => zoneById.get(id)?.name,
    supplier: (id) => supplierById.get(id)?.name,
    category: (id) => categoryById.get(id),
    role: (id) => roleById.get(id)?.name,
    user: (id) => userNames.get(id),
    unit: (idOrCode) => unitNames.get(idOrCode),
  }
  const rows: AuditRow[] = (auditLogs ?? []).map((log) => ({ log, ...describeAudit(log, names) }))

  const columns: Array<DataTableColumn<AuditRow>> = [
    { key: 'at', header: 'เมื่อไร', className: 'whitespace-nowrap', render: ({ log }) => formatShortDateTime(log.createdAt) },
    { key: 'user', header: 'ใคร', render: ({ log }) => userNames.get(log.userId) ?? '-' },
    {
      key: 'action',
      header: 'ทำอะไร',
      render: ({ log, subject }) => (
        <span className="flex flex-col">
          <span className="font-medium">{AUDIT_ACTION_LABEL[log.action] ?? log.action}</span>
          {subject ? <span className="text-xs text-text-secondary">{subject}</span> : null}
        </span>
      ),
    },
    { key: 'changes', header: 'ก่อนแก้ → หลังแก้', className: 'max-w-md', render: ({ changes }) => <Changes changes={changes} /> },
    { key: 'reason', header: 'เหตุผล', render: ({ reason }) => reason ?? '-' },
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="ประวัติการใช้งาน" description="เห็นว่าใครแก้อะไร จากค่าไหนเป็นค่าไหน" />

      <ChipGroup label="ประเภทการแก้ไข" options={GROUPS} value={group} onChange={setGroup} />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <DateRangeFilter value={dateRange} onChange={setDateRange} />
        {group === 'ALL' ? (
          <div className="sm:max-w-xs lg:w-72">
            <Select
              label="การกระทำ"
              placeholder="ทุกการกระทำ"
              options={AUDIT_ACTIONS.map((action) => ({ value: action, label: AUDIT_ACTION_LABEL[action] }))}
              value={actionFilter}
              onChange={(event) => setActionFilter(event.target.value as AuditAction | '')}
            />
          </div>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.log._id}
        isLoading={isLoading}
        error={error}
        onRetry={() => void refetch()}
        emptyMessage="ไม่มีประวัติในช่วงนี้"
      />

      {users ? (
        <SectionCard title="เข้าใช้ล่าสุด" subtitle="ใครไม่ได้ใช้แล้ว ควรปิดบัญชี" link={{ to: '/management/users', label: 'จัดการผู้ใช้' }}>
          <CompactTable
            stackOnPhone
            rows={users.filter((user) => user.status === 'ACTIVE').sort((a, b) => (b.lastLoginAt ?? '').localeCompare(a.lastLoginAt ?? ''))}
            rowKey={(user) => user._id}
            emptyMessage="ไม่มีผู้ใช้"
            columns={[
              { key: 'name', header: 'ผู้ใช้', render: (user) => <span className="font-medium">{user.name || user.username}</span> },
              { key: 'role', header: 'บทบาท', render: (user) => roleById.get(user.roleId)?.name ?? '-' },
              {
                key: 'zones',
                header: 'โซน',
                render: (user) =>
                  roleById.get(user.roleId)?.allZoneAccess
                    ? 'ทุกโซน'
                    : user.zoneIds.map((id) => zoneById.get(id)?.name ?? '-').join(', ') || '-',
              },
              { key: 'login', header: 'เข้าใช้ล่าสุด', render: (user) => <LastLogin user={user} /> },
            ]}
          />
        </SectionCard>
      ) : null}
    </div>
  )
}

function Changes({ changes }: { changes: AuditDescription['changes'] }) {
  const [isExpanded, setIsExpanded] = useState(false)
  if (changes.length === 0) {
    return <span className="text-text-secondary">-</span>
  }
  const shown = isExpanded ? changes : changes.slice(0, CHANGES_SHOWN)
  return (
    <span className="flex flex-col gap-1">
      {shown.map((change) => (
        <span key={change.label} className="break-words">
          <span className="text-text-secondary">{change.label} </span>
          {change.before !== null ? <span className="text-text-secondary">{change.before} </span> : null}
          {change.before !== null && change.after !== null ? <span aria-label="เปลี่ยนเป็น">→ </span> : null}
          {change.after !== null ? <b className="font-semibold">{change.after}</b> : null}
        </span>
      ))}
      {changes.length > CHANGES_SHOWN ? (
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="-my-1 min-h-10 self-end text-sm font-semibold text-primary hover:underline sm:self-start"
        >
          {isExpanded ? 'ย่อ' : `ดูอีก ${changes.length - CHANGES_SHOWN} อย่าง`}
        </button>
      ) : null}
    </span>
  )
}

function LastLogin({ user }: { user: UserAccount }) {
  if (!user.lastLoginAt) {
    return <Badge color="warning">ยังไม่เคยเข้า</Badge>
  }
  const days = Math.floor((Date.now() - Date.parse(user.lastLoginAt)) / DAY_MS)
  return days >= UNUSED_DAYS ? <Badge color="warning">ไม่ได้เข้า {days} วัน</Badge> : <>{formatShortDateTime(user.lastLoginAt)}</>
}
