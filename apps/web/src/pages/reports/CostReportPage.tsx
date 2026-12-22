import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { reportsApi, type CostBreakdown, type CostBreakdownRow, type CostGroup } from '@/api/endpoints/reports'
import { Badge } from '@/components/Badge'
import { ChipGroup } from '@/components/ChipGroup'
import { DataTable } from '@/components/DataTable'
import { IngredientLink } from '@/components/DetailLink'
import { ErrorState } from '@/components/ErrorState'
import { LoadingState } from '@/components/LoadingState'
import { SectionCard } from '@/components/SectionCard'
import { StatusTile } from '@/components/StatusTile'
import { formatPeriod } from '@/utils/calendarDate'
import { getPresetRange, toDateParams, type DateRangeValue } from '@/utils/dateRange'
import { formatCurrency } from '@/utils/format'
import { DailyCostCard } from './components/DailyCostCard'
import { ReportHeader } from '@/components/ReportHeader'

/** Checked for colour-blind separation as a set; each group keeps its colour whatever its size. */
const GROUPS: Record<CostGroup, { label: string; color: string }> = {
  USED: { label: 'ใช้ทำอาหารและขาย', color: '#2563eb' },
  STAFF_MEAL: { label: 'อาหารพนักงาน', color: '#0f766e' },
  WASTE: { label: 'ของเสีย', color: '#c2410c' },
  SHORTAGE: { label: 'ปรับลดและนับขาด', color: '#475569' },
}

const TABS = [
  { value: 'byCategory', label: 'ตามหมวดหมู่' },
  { value: 'byIngredient', label: 'วัตถุดิบที่ใช้มากสุด' },
  { value: 'byZone', label: 'ตามโซน' },
] as const
type Tab = (typeof TABS)[number]['value']

/** A cost going up by this much is worth a look. */
const NOTABLE_RISE_PERCENT = 5

const formatPercent = (value: number | null) => (value === null ? '-' : `${value.toFixed(1)}%`)
const formatChange = (value: number | null) => (value === null ? 'ไม่มีช่วงก่อน' : `${value > 0 ? '+' : ''}${value.toFixed(1)}%`)

export function CostReportPage() {
  const [dateRange, setDateRange] = useState<DateRangeValue>(() => getPresetRange('thisMonth'))
  const [zoneFilter, setZoneFilter] = useState('')
  const [tab, setTab] = useState<Tab>('byCategory')

  const filter = { ...toDateParams(dateRange), zoneId: zoneFilter || undefined }
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['reports', 'cost-breakdown', filter],
    queryFn: () => reportsApi.costBreakdown(filter),
  })
  // The daily figures cover the same days as the totals, also when the filter has no dates.
  const dailyFilter = data ? { dateFrom: data.current.from, dateTo: data.current.to, zoneId: filter.zoneId } : null
  const { data: daily } = useQuery({
    queryKey: ['reports', 'cost', dailyFilter],
    queryFn: () => reportsApi.cost(dailyFilter ?? undefined),
    enabled: Boolean(dailyFilter),
  })

  return (
    <div className="flex flex-col gap-4">
      <ReportHeader
        title="รายงานต้นทุน"
        description="แยกของที่ใช้จริง ของเสีย และของที่นับขาด พร้อมเทียบช่วงก่อน"
        onExport={(format) => reportsApi.exportCost(format, filter)}
        range={{ value: dateRange, onChange: setDateRange }}
        zone={{ value: zoneFilter, onChange: setZoneFilter }}
      />

      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isLoading || !data ? (
        <LoadingState />
      ) : (
        <>
          <Totals data={data} />
          <GroupBar data={data} />

          <ChipGroup label="แยกต้นทุน" options={TABS} value={tab} onChange={setTab} />
          <DataTable
            rows={data[tab]}
            rowKey={(row) => row.id}
            emptyMessage="ไม่มีต้นทุนในช่วงนี้"
            columns={[
              {
                key: 'name',
                header: tab === 'byZone' ? 'โซน' : tab === 'byIngredient' ? 'วัตถุดิบ' : 'หมวดหมู่',
                render: (row: CostBreakdownRow) =>
                  tab === 'byIngredient' ? (
                    <IngredientLink id={row.id}>{row.name}</IngredientLink>
                  ) : (
                    <span className="font-medium">{row.name}</span>
                  ),
              },
              { key: 'cost', header: 'ต้นทุน', className: 'num', render: (row) => <b>{formatCurrency(row.cost)}</b> },
              { key: 'percent', header: 'สัดส่วน', className: 'num', render: (row) => formatPercent(row.percent) },
              { key: 'previous', header: 'ช่วงก่อน', className: 'num', render: (row) => formatCurrency(row.previousCost) },
              {
                key: 'change',
                header: 'เปลี่ยนไป',
                render: (row) => (
                  <Badge color={(row.changePercent ?? 0) >= NOTABLE_RISE_PERCENT ? 'warning' : 'gray'}>
                    {formatChange(row.changePercent)}
                  </Badge>
                ),
              },
            ]}
          />

          {daily ? <DailyCostCard trend={daily.trend} /> : null}
        </>
      )}
    </div>
  )
}

function Totals({ data }: { data: CostBreakdown }) {
  const { total, groups } = data
  const lost = groups.filter((row) => row.group === 'WASTE' || row.group === 'SHORTAGE').reduce((sum, row) => sum + row.cost, 0)
  const difference = total.cost - total.previousCost
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatusTile label="ต้นทุนรวม" value={formatCurrency(total.cost)} hint={formatPeriod(data.current.from, data.current.to)} />
      <StatusTile label="ช่วงก่อน" value={formatCurrency(total.previousCost)} hint={formatPeriod(data.previous.from, data.previous.to)} />
      <StatusTile
        label="เปลี่ยนไป"
        value={total.changePercent === null ? '-' : formatChange(total.changePercent)}
        hint={
          total.changePercent === null
            ? 'ช่วงก่อนไม่มีต้นทุน'
            : `${difference >= 0 ? 'เพิ่ม' : 'ลด'} ${formatCurrency(Math.abs(difference))}`
        }
        tone={(total.changePercent ?? 0) >= NOTABLE_RISE_PERCENT ? 'warning' : 'default'}
      />
      <StatusTile
        label="หายโดยไม่ได้ขาย"
        value={formatCurrency(lost)}
        hint="ของเสีย ปรับลด และนับขาด"
        tone={lost > 0 ? 'danger' : 'default'}
      />
    </div>
  )
}

function GroupBar({ data }: { data: CostBreakdown }) {
  const shown = data.groups.filter((row) => row.cost > 0)
  return (
    <SectionCard title="เงินหายไปกับอะไร">
      {shown.length > 0 ? (
        <div className="flex h-7 gap-0.5 overflow-hidden rounded-md" aria-hidden>
          {shown.map((row) => (
            <span
              key={row.group}
              title={`${GROUPS[row.group].label} ${formatCurrency(row.cost)}`}
              className="h-full min-w-1 rounded-sm"
              style={{ flexGrow: row.cost, flexBasis: 0, backgroundColor: GROUPS[row.group].color }}
            />
          ))}
        </div>
      ) : null}
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.groups.map((row) => (
          <div key={row.group} className="flex gap-2.5">
            <span className="mt-1.5 size-3 shrink-0 rounded-sm" style={{ backgroundColor: GROUPS[row.group].color }} aria-hidden />
            <div className="min-w-0">
              <dt className="text-sm text-text-primary">
                {GROUPS[row.group].label} {formatPercent(row.percent)}
              </dt>
              <dd className="num text-lg font-bold text-text-primary">{formatCurrency(row.cost)}</dd>
              <dd className="text-xs text-text-secondary">
                ช่วงก่อน {formatCurrency(row.previousCost)}
                {row.changePercent === null ? '' : ` (${formatChange(row.changePercent)})`}
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </SectionCard>
  )
}
