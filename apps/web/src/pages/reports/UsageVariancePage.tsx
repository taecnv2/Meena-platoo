import { Fragment, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { reportsApi, type UsageVarianceRow } from '@/api/endpoints/reports'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { Alert } from '@/components/Alert'
import { Badge } from '@/components/Badge'
import { Card, CardBody } from '@/components/Card'
import { DateRangeFilter } from '@/components/DateRangeFilter'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { LinkButton } from '@/components/LinkButton'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { StatusTile } from '@/components/StatusTile'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import { getBaseUnitName } from '@/pages/inventory/components/inventoryFormat'
import { addDays, formatShortDate, today } from '@/utils/calendarDate'
import type { DateRangeValue } from '@/utils/dateRange'
import { formatCurrency, formatFactor, formatNumber } from '@/utils/format'

const NAMES_SHOWN = 8

const signed = (value: number, text: string) => `${value > 0 ? '+' : value < 0 ? '-' : ''}${text}`
const rowKey = (row: { ingredientId: string; zoneId: string }) => `${row.ingredientId}|${row.zoneId}`

function listNames(names: string[]): string {
  const shown = names.slice(0, NAMES_SHOWN).join(', ')
  return names.length > NAMES_SHOWN ? `${shown} และอีก ${formatNumber(names.length - NAMES_SHOWN)} รายการ` : shown
}

export function UsageVariancePage() {
  const accessibleZoneIds = useAccessibleZoneIds()
  const canCount = usePermission(PERMISSIONS.STOCK_COUNT_CREATE)
  const canSeeRecipes = usePermission(PERMISSIONS.RECIPES_READ)
  const [range, setRange] = useState<DateRangeValue>(() => ({ dateFrom: addDays(today(), -6), dateTo: today() }))
  const [zoneId, setZoneId] = useState('')
  const [openKey, setOpenKey] = useState<string | null>(null)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['reports', 'usage-variance', range.dateFrom, range.dateTo, zoneId],
    queryFn: () =>
      reportsApi.usageVariance({
        dateFrom: range.dateFrom ?? undefined,
        dateTo: range.dateTo ?? undefined,
        zoneId: zoneId || undefined,
      }),
  })
  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })
  const { data: zones } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  const ingredientMap = useMemo(() => new Map((ingredients ?? []).map((row) => [row._id, row])), [ingredients])
  const zoneMap = useMemo(() => new Map((zones ?? []).map((zone) => [zone._id, zone.name])), [zones])
  const nameOf = (ingredientId: string) => ingredientMap.get(ingredientId)?.name ?? '-'

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="ควรใช้ เทียบกับ ใช้จริง"
        description="เห็นว่าของหายไปกับอะไรที่ไม่ใช่ยอดขาย ใช้จริงคิดจากการตรวจนับ จึงต้องนับอย่างน้อยสัปดาห์ละครั้ง"
        actions={
          canCount ? (
            <LinkButton to="/stock-counts/new" variant="secondary">
              ไปตรวจนับ
            </LinkButton>
          ) : null
        }
      />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <DateRangeFilter value={range} onChange={setRange} />
        <div className="sm:w-56">
          <Select
            id="variance-zone"
            label="โซน"
            placeholder="ทุกโซน"
            options={(zones ?? [])
              .filter((zone) => zone.status === 'ACTIVE' && (!accessibleZoneIds || accessibleZoneIds.includes(zone._id)))
              .map((zone) => ({ value: zone._id, label: zone.name }))}
            value={zoneId}
            onChange={(event) => setZoneId(event.target.value)}
          />
        </div>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatusTile
              label="ใช้เกินสูตร"
              value={formatCurrency(data.overValue)}
              hint={`${formatShortDate(data.dateFrom)} - ${formatShortDate(data.dateTo)}`}
              tone={data.overValue > 0 ? 'warning' : 'default'}
            />
            <StatusTile
              label={`รายการที่ใช้เกิน ${formatNumber(data.thresholdPercent)}%`}
              value={`${formatNumber(data.overCount)} รายการ`}
              hint={`รวม ${formatCurrency(data.overCountValue)}`}
              tone={data.overCount > 0 ? 'warning' : 'default'}
            />
            <StatusTile
              label="ตรวจนับล่าสุด"
              value={data.lastCountedAt ? formatShortDate(data.lastCountedAt) : 'ยังไม่ได้นับ'}
              hint="เฉพาะผลนับที่อนุมัติแล้ว"
            />
          </div>

          {data.missingSalesDates.length > 0 ? (
            <Alert tone="warning" title={`ไม่มียอดขาย ${formatNumber(data.missingSalesDates.length)} วันในช่วงที่เทียบ`}>
              <p>
                {data.missingSalesDates.slice(0, NAMES_SHOWN).map(formatShortDate).join(', ')}
                {data.missingSalesDates.length > NAMES_SHOWN ? ' และวันอื่น' : ''} ถ้าร้านเปิดวันนั้น ให้บันทึกยอดขายก่อน
                ไม่อย่างนั้นจะดูเหมือนใช้เกิน
              </p>
            </Alert>
          ) : null}

          <Card>
            <CardBody className="sm:overflow-x-auto">
              {data.rows.length === 0 ? (
                <EmptyState
                  title="ยังเทียบไม่ได้"
                  description="ต้องมียอดขายที่ตัดตามสูตร และผลตรวจนับที่อนุมัติแล้วในช่วงวันที่เลือก"
                />
              ) : (
                <table className="table-stack w-full text-left text-sm sm:min-w-[820px]">
                  <thead className="text-text-secondary">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">วัตถุดิบ</th>
                      <th className="py-2 pr-3 text-right font-semibold">ควรใช้ตามสูตร</th>
                      <th className="py-2 pr-3 text-right font-semibold">ใช้จริง</th>
                      <th className="py-2 pr-3 text-right font-semibold">ต่างกัน</th>
                      <th className="py-2 pr-3 text-right font-semibold">คิดเป็นเงิน</th>
                      <th className="py-2 text-right font-semibold">ดูที่มา</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60">
                    {data.rows.map((row) => {
                      const key = rowKey(row)
                      const isOpen = openKey === key
                      const unit = getBaseUnitName(ingredientMap.get(row.ingredientId), units)
                      return (
                        <Fragment key={key}>
                          <tr>
                            <td className="py-3 pr-3">
                              <span className="flex flex-col">
                                <span className="font-semibold text-text-primary">{nameOf(row.ingredientId)}</span>
                                <span className="text-xs font-normal text-text-secondary">
                                  {zoneMap.get(row.zoneId) ?? '-'} · ขาย {formatShortDate(row.salesFrom)} - {formatShortDate(row.salesTo)}
                                </span>
                              </span>
                            </td>
                            <td className="num py-3 pr-3 text-right" data-label="ควรใช้ตามสูตร">
                              {formatFactor(row.expected)} {unit}
                            </td>
                            <td className="num py-3 pr-3 text-right font-semibold" data-label="ใช้จริง">
                              {formatFactor(row.actual)} {unit}
                            </td>
                            <td className="num py-3 pr-3 text-right" data-label="ต่างกัน">
                              <Badge color={row.isOver ? 'warning' : 'gray'}>
                                {row.difference === 0
                                  ? 'ตรงกัน'
                                  : `${signed(row.difference, `${formatFactor(Math.abs(row.difference))} ${unit}`)} (${signed(
                                      row.differencePercent,
                                      `${Math.abs(row.differencePercent).toFixed(1)}%`,
                                    )})`}
                              </Badge>
                            </td>
                            <td className="num py-3 pr-3 text-right" data-label="คิดเป็นเงิน">
                              {formatCurrency(row.differenceValue)}
                            </td>
                            <td className="py-1 text-right">
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                aria-label={`ดูที่มาของ ${nameOf(row.ingredientId)}`}
                                className="row-action text-primary"
                                onClick={() => setOpenKey(isOpen ? null : key)}
                              >
                                {isOpen ? 'ปิด' : 'ดูที่มา'}
                              </button>
                            </td>
                          </tr>
                          {isOpen ? (
                            <tr>
                              <td colSpan={6} className="pb-4">
                                <VarianceSource row={row} unit={unit} canCount={canCount} canSeeRecipes={canSeeRecipes} />
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </CardBody>
          </Card>

          {data.uncounted.length > 0 ? (
            <Alert title={`อีก ${formatNumber(data.uncounted.length)} รายการยังเทียบไม่ได้ เพราะยังไม่ได้นับในช่วงนี้`}>
              <p>{listNames(data.uncounted.map((row) => nameOf(row.ingredientId)))}</p>
            </Alert>
          ) : null}
          {data.incomparable.length > 0 ? (
            <Alert title="เทียบไม่ได้เพราะเปลี่ยนหน่วยหลักระหว่างช่วงนี้">
              <p>{listNames(data.incomparable.map((row) => nameOf(row.ingredientId)))}</p>
            </Alert>
          ) : null}
        </>
      )}
    </div>
  )
}

interface VarianceSourceProps {
  row: UsageVarianceRow
  unit: string
  canCount: boolean
  canSeeRecipes: boolean
}

function VarianceSource({ row, unit, canCount, canSeeRecipes }: VarianceSourceProps) {
  const parts = [
    { label: row.isOpeningEstimated ? 'เริ่มต้นมี (ตามระบบ)' : 'นับได้ครั้งก่อน', value: row.opening },
    { label: '+ เข้ามา', value: row.received },
    { label: '- ของเสียที่แจ้ง', value: row.waste },
    { label: '- ออกทางอื่น', value: row.otherOut },
    { label: `- นับได้ ${formatShortDate(row.countedAt)}`, value: row.closing },
  ]
  return (
    <div className="flex w-full flex-col gap-3 rounded-2xl bg-primary/[0.06] p-4 text-left font-normal">
      <p className="text-text-primary">
        {row.soldQuantity > 0
          ? `ขายไป ${formatNumber(row.soldQuantity)} จาน/ขวด สูตรให้ใช้เฉลี่ยหน่วยละ ${formatFactor(row.expected / row.soldQuantity)} ${unit} แต่ใช้จริงเฉลี่ย ${formatFactor(row.actual / row.soldQuantity)} ${unit}`
          : 'ไม่มียอดขายที่ใช้ของนี้ แต่ของลดลง'}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {parts.map((part) => (
          <div key={part.label} className="flex flex-col rounded-xl bg-white/80 px-3 py-2">
            <span className="text-xs text-text-secondary">{part.label}</span>
            <span className="num font-bold text-text-primary">
              {formatFactor(part.value)} {unit}
            </span>
          </div>
        ))}
        <div className="flex flex-col rounded-xl bg-primary-light px-3 py-2">
          <span className="text-xs text-text-primary">= ใช้จริง</span>
          <span className="num font-bold text-text-primary">
            {formatFactor(row.actual)} {unit}
          </span>
        </div>
      </div>
      {row.isOpeningEstimated ? (
        <p className="text-xs text-text-secondary">ก่อนช่วงนี้ยังไม่เคยนับ จึงใช้ยอดในระบบเป็นจุดเริ่ม ตัวเลขจะแม่นขึ้นหลังนับครั้งถัดไป</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {canSeeRecipes ? (
          <LinkButton to={`/master-data/recipes?ingredientId=${row.ingredientId}`} variant="secondary">
            ดูสูตรที่ใช้ของนี้
          </LinkButton>
        ) : null}
        {canCount ? (
          <LinkButton to={`/stock-counts/new?zoneId=${row.zoneId}`} variant="secondary">
            นับของใหม่
          </LinkButton>
        ) : null}
      </div>
    </div>
  )
}
