import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, ChevronRight, LayoutDashboard, MessageCircleQuestion, Package, Plus } from 'lucide-react'
import { insightsApi } from '@/api/endpoints/insights'
import { requisitionsApi } from '@/api/endpoints/requisitions'
import { zonesApi } from '@/api/endpoints/zones'
import { Card } from '@/components/Card'
import { Badge } from '@/components/Badge'
import { LoadingState } from '@/components/LoadingState'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { useAuth } from '@/features/auth/AuthContext'
import { openHelpChat } from '@/features/help/openHelpChat'
import { NAV_STANDALONE, QUICK_ACTIONS, hasNavPermission } from '@/constants/nav'
import { PERMISSIONS } from '@/constants/permissions'
import { REQUISITION_STATUS_COLOR, REQUISITION_STATUS_LABEL } from '@/constants/labels'
import { formatDateTime } from '@/utils/format'
import { cn } from '@/utils/cn'
import { LowStockPicker } from './home/LowStockPicker'
import { TodayTasks } from './home/TodayTasks'

const RECENT_REQUISITIONS = 5

/**
 * Everyone's start page, built for the phone in the kitchen: what needs doing today, what the
 * zone is running out of, one big "create requisition" button, the everyday jobs the user's role allows, and their latest requisitions.
 */
export function HomePage() {
  const { user } = useAuth()
  const can = (permission: Parameters<typeof hasNavPermission>[1]) => hasNavPermission(user, permission)
  const canCreateRequisition = can(PERMISSIONS.REQUISITION_CREATE)
  const canReadRequisitions = can(PERMISSIONS.REQUISITION_READ)

  const zonesQuery = useQuery({
    queryKey: ['zones'],
    queryFn: zonesApi.list,
    enabled: can(PERMISSIONS.ZONES_READ),
    staleTime: 5 * 60_000,
  })
  // Extra help only: if it fails, the page still works without it.
  const { data: insight } = useQuery({
    queryKey: ['insights', 'home'],
    queryFn: insightsApi.home,
    refetchInterval: 60_000,
  })
  const requisitionsQuery = useQuery({
    queryKey: ['requisitions', 'home'],
    queryFn: () => requisitionsApi.list(),
    enabled: canReadRequisitions,
  })

  const zoneName = useMemo(() => new Map((zonesQuery.data ?? []).map((zone) => [zone._id, zone.name])), [zonesQuery.data])
  const myZones = user?.isSuperScope ? ['ทุกโซน'] : (user?.zoneIds ?? []).map((id) => zoneName.get(id)).filter(Boolean)
  const recent = useMemo(
    () =>
      [...(requisitionsQuery.data ?? [])]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, RECENT_REQUISITIONS),
    [requisitionsQuery.data],
  )
  const tiles = QUICK_ACTIONS.filter((action) => action.path !== '/requisitions/new' && can(action.permission))

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <section className="flex flex-col gap-1 px-1 pt-1">
        <span className="text-sm text-text-secondary">สวัสดี {user?.name || user?.username}</span>
        <h1 className="text-2xl font-extrabold text-text-primary sm:text-3xl">วันนี้ต้องการทำอะไร?</h1>
        {myZones.length > 0 ? (
          <div className="mt-1 flex flex-wrap gap-2">
            {myZones.map((name) => (
              <span key={name} className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                โซน: {name}
              </span>
            ))}
          </div>
        ) : null}
      </section>

      {insight ? <TodayTasks insight={insight} /> : null}
      {insight ? <LowStockPicker rows={insight.lowStock} /> : null}

      {canCreateRequisition ? (
        <Link
          to="/requisitions/new"
          className="flex min-h-20 items-center gap-4 rounded-3xl bg-gradient-to-br from-primary to-accent px-5 text-white shadow-xl shadow-accent/30 transition-all hover:-translate-y-0.5 hover:brightness-110"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/20">
            <Plus className="size-6" strokeWidth={2.5} />
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-lg font-bold">สร้างใบเบิก</span>
            <span className="text-sm text-blue-100">ขอวัตถุดิบจากคลังเข้าโซนของคุณ</span>
          </span>
          <ArrowRight className="size-5" />
        </Link>
      ) : null}

      <section aria-label="ทางลัด" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {can(PERMISSIONS.INVENTORY_READ) ? (
          <Tile to="/inventory/balances" icon={<Package className="size-5" />} chip="bg-blue-100 text-blue-700" label="สต๊อกคงเหลือ" />
        ) : null}
        {tiles.map((action) => (
          <Tile key={action.label} to={action.path} icon={<action.icon className="size-5" />} chip={action.chip} label={action.label} />
        ))}
        {can(NAV_STANDALONE.permission) ? (
          <Tile to={NAV_STANDALONE.path} icon={<LayoutDashboard className="size-5" />} chip="bg-indigo-100 text-indigo-700" label="ภาพรวมร้าน" />
        ) : null}
        <button
          type="button"
          onClick={openHelpChat}
          className="glass flex min-h-24 flex-col justify-between gap-3 rounded-2xl p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/15"
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <MessageCircleQuestion className="size-5" />
          </span>
          <span className="font-semibold text-text-primary">ถามวิธีใช้งาน</span>
        </button>
      </section>

      {canReadRequisitions ? (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-base font-bold text-text-primary">ใบเบิกล่าสุด</h2>
            <Link to="/requisitions" className="text-sm font-semibold text-primary hover:underline">
              ดูทั้งหมด
            </Link>
          </div>
          {requisitionsQuery.isLoading ? (
            <LoadingState />
          ) : requisitionsQuery.error && recent.length === 0 ? (
            <Card>
              <ErrorState error={requisitionsQuery.error} onRetry={() => void requisitionsQuery.refetch()} />
            </Card>
          ) : recent.length === 0 ? (
            <Card>
              <EmptyState title="ยังไม่มีใบเบิก" description={canCreateRequisition ? 'กด “สร้างใบเบิก” ด้านบนเพื่อขอของ' : undefined} />
            </Card>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {recent.map((requisition) => (
                <li key={requisition._id}>
                  <Link
                    to={`/requisitions/${requisition._id}`}
                    className="glass flex min-h-16 items-center gap-3 rounded-2xl px-4 py-2.5 transition-colors hover:bg-white"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="num font-semibold text-text-primary">{requisition.code}</span>
                      <span className="text-xs text-text-secondary">
                        {zoneName.get(requisition.fromZoneId) ?? 'คลัง'} → {zoneName.get(requisition.toZoneId) ?? 'โซน'}
                      </span>
                      <span className="text-xs text-text-secondary">
                        {requisition.items.length} รายการ · {formatDateTime(requisition.createdAt)}
                      </span>
                    </span>
                    <Badge color={REQUISITION_STATUS_COLOR[requisition.status]}>{REQUISITION_STATUS_LABEL[requisition.status]}</Badge>
                    <ChevronRight className="size-4 shrink-0 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  )
}

function Tile({ to, icon, chip, label }: { to: string; icon: ReactNode; chip: string; label: string }) {
  return (
    <Link
      to={to}
      className="glass flex min-h-24 flex-col justify-between gap-3 rounded-2xl p-4 transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/15"
    >
      <span className={cn('flex size-10 items-center justify-center rounded-xl', chip)}>{icon}</span>
      <span className="font-semibold text-text-primary">{label}</span>
    </Link>
  )
}
