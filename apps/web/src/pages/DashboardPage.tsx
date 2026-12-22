import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, ChevronRight, ClipboardList, RefreshCw, ShoppingCart, Trash2, Wallet } from 'lucide-react'
import { dashboardApi } from '@/api/endpoints/dashboard'
import { StatCard } from '@/components/StatCard'
import { Card } from '@/components/Card'
import { Badge, type BadgeColor } from '@/components/Badge'
import { LoadingState } from '@/components/LoadingState'
import { ErrorState } from '@/components/ErrorState'
import { DataTable } from '@/components/DataTable'
import { useAuth } from '@/features/auth/AuthContext'
import { hasNavPermission, QUICK_ACTIONS } from '@/constants/nav'
import { type PermissionCode, PERMISSIONS } from '@/constants/permissions'
import { MOVEMENT_TYPE_LABEL } from '@/constants/labels'
import { formatCurrency, formatNumber } from '@/utils/format'
import { cn } from '@/utils/cn'
import { MoneySection } from './dashboard/MoneySection'
import type { MovementType } from '@/types/entities'
import { shortDate, TREND_RANGES } from './dashboard/chartFormat'
import { TrendCard } from './dashboard/TrendCard'
import { LowStockCard } from './dashboard/LowStockCard'
import { ZoneCard } from './dashboard/ZoneCard'

const REFRESH_MS = 60_000

const MOVEMENT_BADGE: Partial<Record<MovementType, BadgeColor>> = {
  STOCK_IN: 'success',
  ADJUSTMENT_IN: 'success',
  PRODUCTION_IN: 'success',
  TRANSFER_IN: 'info',
  TRANSFER_OUT: 'info',
  STOCK_OUT: 'warning',
  AUTO_DEDUCTION: 'warning',
  AUTO_DEDUCTION_CANCEL: 'success',
  PRODUCTION_OUT: 'warning',
  ADJUSTMENT_OUT: 'warning',
  WASTE: 'danger',
}

const longDate = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const clock = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit' })

function greeting(now: Date): string {
  const hour = now.getHours()
  if (hour < 12) return 'สวัสดีตอนเช้า'
  if (hour < 17) return 'สวัสดีตอนบ่าย'
  return 'สวัสดีตอนเย็น'
}

export function DashboardPage() {
  const { user } = useAuth()
  const can = (permission: PermissionCode) => hasNavPermission(user, permission)
  const [trendDays, setTrendDays] = useState<(typeof TREND_RANGES)[number]>(14)

  const summaryQuery = useQuery({
    queryKey: ['dashboard', 'owner'],
    queryFn: () => dashboardApi.ownerSummary(),
    refetchInterval: REFRESH_MS,
  })
  const insightsQuery = useQuery({
    queryKey: ['dashboard', 'insights', trendDays],
    queryFn: () => dashboardApi.insights(trendDays),
    refetchInterval: REFRESH_MS,
    placeholderData: (previous) => previous,
  })

  const summary = summaryQuery.data
  const insights = insightsQuery.data
  const insightsError = insights ? null : <ErrorState error={insightsQuery.error} onRetry={() => void insightsQuery.refetch()} />
  const insightsFailed = !insights && Boolean(insightsQuery.error)
  const now = new Date()
  const updatedAt = Math.max(summaryQuery.dataUpdatedAt, insightsQuery.dataUpdatedAt)
  const isRefreshing = summaryQuery.isFetching || insightsQuery.isFetching

  const tasks = summary
    ? [
        {
          label: 'ใบเบิกรออนุมัติ',
          count: summary.operations.pending.requisitions,
          path: '/requisitions',
          dot: 'bg-amber-500',
          permission: PERMISSIONS.REQUISITION_READ,
        },
        {
          label: 'การโอนรอดำเนินการ',
          count: summary.operations.pendingTransfers,
          path: '/inventory/transfers',
          dot: 'bg-primary',
          permission: PERMISSIONS.TRANSFER_READ,
        },
        {
          label: 'ใบสั่งซื้อรออนุมัติ',
          count: summary.operations.pending.purchaseOrders,
          path: '/purchasing',
          dot: 'bg-violet',
          permission: PERMISSIONS.PURCHASING_READ,
        },
        {
          label: 'ของเสียรออนุมัติ',
          count: summary.operations.pending.waste,
          path: '/waste',
          dot: 'bg-red-500',
          permission: PERMISSIONS.WASTE_READ,
        },
        {
          label: 'ตรวจนับรออนุมัติ',
          count: summary.operations.pending.stockCounts,
          path: '/stock-counts',
          dot: 'bg-sky-500',
          permission: PERMISSIONS.STOCK_COUNT_READ,
        },
      ].filter((task) => can(task.permission))
    : []
  const taskTotal = tasks.reduce((sum, task) => sum + task.count, 0)
  const quickActions = QUICK_ACTIONS.filter((action) => can(action.permission)).slice(0, 4)

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-5">
      <section className="flex flex-col gap-4 px-1 pt-1 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-1">
          <span className="text-sm text-text-secondary">{longDate.format(now)}</span>
          <h1 className="text-2xl font-extrabold text-text-primary sm:text-3xl">
            {greeting(now)} คุณ {user?.name || user?.username}
          </h1>
          {summary ? (
            <p className="text-[0.95rem] text-slate-600">
              มี <b className="text-amber-700">{formatNumber(taskTotal)} งาน</b> รอดำเนินการ และ{' '}
              <b className="text-red-700">{formatNumber(summary.inventory.outOfStockCount)} รายการ</b> หมดสต๊อก
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => void Promise.all([summaryQuery.refetch(), insightsQuery.refetch()])}
          className="flex h-10 w-fit items-center gap-2 rounded-full bg-success-light/80 px-4 text-sm font-semibold text-green-700 transition-colors hover:bg-success-light"
          title="ข้อมูลอัปเดตเองทุก 60 วินาที กดเพื่ออัปเดตทันที"
        >
          {isRefreshing ? <RefreshCw className="size-4 animate-spin" /> : <span className="animate-live size-2 rounded-full bg-success" />}
          Live · อัปเดต {updatedAt ? clock.format(updatedAt) : '-'} น.
        </button>
      </section>

      {quickActions.length > 0 ? (
        <section aria-label="ทางลัด" className="grid grid-cols-[repeat(auto-fit,minmax(11.5rem,1fr))] gap-3">
          {quickActions.map((action) => (
            <Link
              key={action.path + action.label}
              to={action.path}
              className="glass group flex min-h-16 items-center gap-3 rounded-2xl p-3 transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/15"
            >
              <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', action.chip)}>
                <action.icon className="size-5" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-semibold text-text-primary">{action.label}</span>
                <span className="hidden truncate text-xs text-text-secondary sm:block">{action.description}</span>
              </span>
              <ArrowRight className="ml-auto hidden size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-primary sm:block" />
            </Link>
          ))}
        </section>
      ) : null}

      {!summary ? (
        summaryQuery.error ? (
          <Card>
            <ErrorState error={summaryQuery.error} onRetry={() => void summaryQuery.refetch()} />
          </Card>
        ) : (
          <LoadingState />
        )
      ) : (
        <>
          <section aria-label="ตัวเลขหลัก" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="มูลค่าสต๊อกทั้งร้าน"
              value={formatCurrency(summary.inventory.stockValue)}
              icon={Wallet}
              footer={
                <>
                  ใกล้หมด <b className="text-amber-700">{formatNumber(summary.inventory.lowStockCount)}</b> · หมด{' '}
                  <b className="text-red-700">{formatNumber(summary.inventory.outOfStockCount)}</b> รายการ
                </>
              }
            />
            <StatCard
              label="ยอดจัดซื้อเดือนนี้"
              value={formatCurrency(summary.purchasing.thisMonth)}
              icon={ShoppingCart}
              trend={{ value: summary.purchasing.changePercent, label: 'เทียบเดือนก่อน' }}
              footer={`วันนี้ ${formatCurrency(summary.purchasing.today)}`}
              sparkline={
                insights
                  ? { values: insights.trend.map((point) => point.inValue), color: '#7c3aed', label: `มูลค่ารับเข้า ${insights.days} วัน` }
                  : undefined
              }
            />
            <StatCard
              label="ของเสียเดือนนี้"
              value={formatCurrency(summary.waste.thisMonth)}
              icon={Trash2}
              tone="danger"
              trend={{ value: summary.waste.changePercent, label: 'เทียบเดือนก่อน', upIsGood: false }}
              footer={`วันนี้ ${formatCurrency(summary.waste.today)}`}
              sparkline={
                insights
                  ? {
                      values: insights.trend.map((point) => point.wasteValue),
                      color: '#f97316',
                      label: `มูลค่าของเสีย ${insights.days} วัน`,
                    }
                  : undefined
              }
            />
            <StatCard
              label="ใบเบิกเดือนนี้"
              value={`${formatNumber(summary.requisition.thisMonth)} ใบ`}
              icon={ClipboardList}
              footer={
                summary.requisition.topRequestingZone ? (
                  <>
                    วันนี้ {formatNumber(summary.requisition.today)} ใบ · เบิกมากสุด{' '}
                    <b className="text-text-primary">{summary.requisition.topRequestingZone.zoneName}</b>
                  </>
                ) : (
                  `วันนี้ ${formatNumber(summary.requisition.today)} ใบ`
                )
              }
            />
          </section>

          <MoneySection />

          <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <TrendCard insights={insights} days={trendDays} onDaysChange={setTrendDays} failure={insightsFailed ? insightsError : null} />

            <Card className="flex flex-col gap-2 p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-text-primary">งานที่รอดำเนินการ</h2>
                <span className="num rounded-full bg-warning-light px-2.5 py-0.5 text-sm font-bold text-amber-800">{taskTotal}</span>
              </div>
              {tasks.length === 0 ? (
                <p className="py-6 text-center text-sm text-text-secondary">ไม่มีงานที่คุณดูแล</p>
              ) : (
                tasks.map((task) => (
                  <Link
                    key={task.label}
                    to={task.path}
                    className={cn(
                      'flex min-h-12 items-center gap-3 rounded-xl px-3 transition-colors hover:bg-white',
                      task.count > 0 ? 'bg-white/70 text-text-primary' : 'text-text-secondary',
                    )}
                  >
                    <span className={cn('size-2 shrink-0 rounded-full', task.count > 0 ? task.dot : 'bg-slate-300')} />
                    <span className="flex-1 text-[0.95rem]">{task.label}</span>
                    <span className="num font-bold">{formatNumber(task.count)}</span>
                    <ChevronRight className="size-4 text-slate-400" />
                  </Link>
                ))
              )}
            </Card>
          </section>

          <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <LowStockCard
              insights={insights}
              canOrder={can(PERMISSIONS.PURCHASING_CREATE)}
              canSeeStock={can(PERMISSIONS.INVENTORY_READ)}
              failure={insightsFailed ? insightsError : null}
            />
            <ZoneCard insights={insights} failure={insightsFailed ? insightsError : null} />
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-base font-bold text-text-primary">ความเคลื่อนไหวล่าสุด</h2>
              {can(PERMISSIONS.INVENTORY_READ) ? (
                <Link
                  to="/inventory/movements"
                  className="-my-2 inline-flex min-h-10 shrink-0 items-center rounded-lg px-2 text-sm font-semibold text-primary hover:underline"
                >
                  ประวัติทั้งหมด
                </Link>
              ) : null}
            </div>
            <DataTable
              isLoading={!insights && !insightsFailed}
              error={insightsQuery.error}
              onRetry={() => void insightsQuery.refetch()}
              rows={insights?.recentMovements ?? []}
              rowKey={(row) => row.id}
              emptyMessage="ยังไม่มีความเคลื่อนไหว"
              columns={[
                {
                  key: 'time',
                  header: 'เวลา',
                  render: (row) => (
                    <span className="num">
                      {shortDate.format(new Date(row.createdAt))} {clock.format(new Date(row.createdAt))}
                    </span>
                  ),
                },
                {
                  key: 'type',
                  header: 'ประเภท',
                  render: (row) => (
                    <Badge color={MOVEMENT_BADGE[row.movementType] ?? 'gray'}>{MOVEMENT_TYPE_LABEL[row.movementType]}</Badge>
                  ),
                },
                { key: 'ingredient', header: 'วัตถุดิบ', render: (row) => <span className="font-medium">{row.ingredientName}</span> },
                { key: 'zone', header: 'โซน', render: (row) => row.zoneName },
                {
                  key: 'qty',
                  header: 'จำนวน',
                  className: 'text-right num',
                  render: (row) => `${formatNumber(row.quantity)} ${row.unitName ?? row.unit}`,
                },
                { key: 'value', header: 'มูลค่า', className: 'text-right num', render: (row) => formatCurrency(row.totalCost) },
                { key: 'by', header: 'โดย', render: (row) => row.performedByName },
              ]}
            />
          </section>
        </>
      )}
    </div>
  )
}
