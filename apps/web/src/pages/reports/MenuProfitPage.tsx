import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { recipesApi } from '@/api/endpoints/recipes'
import { reportsApi, type MenuProfitRow } from '@/api/endpoints/reports'
import { getErrorMessage } from '@/api/errors'
import { Alert } from '@/components/Alert'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ChipGroup } from '@/components/ChipGroup'
import { DateRangeFilter } from '@/components/DateRangeFilter'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { ExcelExportButton } from '@/components/ExcelExportButton'
import { Input } from '@/components/Input'
import { LinkButton } from '@/components/LinkButton'
import { LoadingState } from '@/components/LoadingState'
import { Modal } from '@/components/Modal'
import { PageHeader } from '@/components/PageHeader'
import { StatusTile } from '@/components/StatusTile'
import { useToast } from '@/components/Toast'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import { formatCalendarDate, today } from '@/utils/calendarDate'
import type { DateRangeValue } from '@/utils/dateRange'
import type { ExcelColumn } from '@/utils/excel'
import { formatCurrency, formatNumber } from '@/utils/format'

type Filter = 'ALL' | 'OVER' | 'LEAST'

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'ALL', label: 'ทุกเมนู' },
  { value: 'OVER', label: 'ต้นทุนเกินเป้า' },
  { value: 'LEAST', label: 'กำไรรวมน้อยสุด' },
]

const EXPORT_COLUMNS: Array<ExcelColumn<MenuProfitRow>> = [
  { header: 'เมนู', value: (row) => row.name, width: 30 },
  { header: 'ราคาขาย', value: (row) => row.sellingPrice, width: 12 },
  { header: 'ต้นทุนต่อจาน', value: (row) => row.cost, width: 14 },
  { header: 'ต้นทุน %', value: (row) => row.costPercent, width: 12 },
  { header: 'กำไรต่อจาน', value: (row) => row.profit, width: 14 },
  { header: 'ขายได้ (จาน)', value: (row) => row.soldQuantity, width: 14 },
  { header: 'ยอดขาย', value: (row) => row.soldAmount, width: 14 },
  { header: 'ต้นทุนที่ขายไป', value: (row) => row.soldCost, width: 16 },
  { header: 'กำไรรวม', value: (row) => row.soldProfit, width: 14 },
]

const percentText = (value: number | null) => (value === null ? '-' : `${value.toFixed(1)}%`)

export function MenuProfitPage() {
  const canImport = usePermission(PERMISSIONS.SALES_CREATE)
  const canSeeRecipes = usePermission(PERMISSIONS.RECIPES_READ)
  const canEditRecipes = usePermission(PERMISSIONS.RECIPES_UPDATE)
  const [range, setRange] = useState<DateRangeValue>(() => ({ dateFrom: `${today().slice(0, 7)}-01`, dateTo: today() }))
  const [filter, setFilter] = useState<Filter>('ALL')
  const [isSettingTarget, setIsSettingTarget] = useState(false)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['reports', 'menu-profit', range.dateFrom, range.dateTo],
    queryFn: () => reportsApi.menuProfit({ dateFrom: range.dateFrom ?? undefined, dateTo: range.dateTo ?? undefined }),
  })

  const rows = (data?.rows ?? []).filter((row) => filter !== 'OVER' || row.isOverTarget)
  const sorted = filter === 'LEAST' ? [...rows].sort((a, b) => a.soldProfit - b.soldProfit) : rows
  const worst = (data?.rows ?? [])
    .filter((row) => row.isOverTarget && row.status === 'ACTIVE' && row.suggestedPrice !== null)
    .sort((a, b) => (b.costPercent ?? 0) - (a.costPercent ?? 0))[0]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="กำไรต่อเมนู"
        description="ต้นทุนคิดจากสูตร คูณราคาซื้อเฉลี่ยล่าสุด ราคาซื้อเปลี่ยนเมื่อไร ตัวเลขต่อจานเปลี่ยนตาม"
        actions={
          <>
            {canEditRecipes ? (
              <Button variant="secondary" onClick={() => setIsSettingTarget(true)}>
                ตั้งเป้าต้นทุน
              </Button>
            ) : null}
            <ExcelExportButton
              fileName={`กำไรต่อเมนู_${data?.dateFrom ?? ''}_${data?.dateTo ?? ''}`}
              columns={EXPORT_COLUMNS}
              rows={sorted}
            />
            {canImport ? (
              <LinkButton to="/sales" variant="secondary">
                นำเข้ายอดขาย
              </LinkButton>
            ) : null}
          </>
        }
      />
      <DateRangeFilter value={range} onChange={setRange} />

      {isLoading ? (
        <LoadingState />
      ) : !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data.rows.length === 0 ? (
        <Card>
          <EmptyState
            title="ยังไม่มีสูตรอาหาร"
            description="ใส่สูตรก่อน แล้วระบบจะคิดต้นทุนและกำไรของแต่ละเมนูให้"
            action={canEditRecipes ? <LinkButton to="/master-data/recipes">ใส่สูตรแรก</LinkButton> : null}
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatusTile
              label="ยอดขายเมนูที่มีสูตร"
              value={formatCurrency(data.totals.amount)}
              hint={`จากยอดขาย ${formatNumber(data.salesDays)} วัน`}
            />
            <StatusTile
              label="ต้นทุนวัตถุดิบ"
              value={percentText(data.totals.costPercent)}
              hint={`${formatCurrency(data.totals.cost)} จากสูตร`}
              tone={(data.totals.costPercent ?? 0) > data.targetPercent ? 'warning' : 'default'}
            />
            <StatusTile
              label="กำไรหลังหักวัตถุดิบ"
              value={formatCurrency(data.totals.profit)}
              hint="ยังไม่หักค่าแรง ค่าเช่า ค่าแก๊ส"
              tone={data.totals.profit < 0 ? 'danger' : 'success'}
            />
            <StatusTile
              label="ต้นทุนเกินเป้า"
              value={`${formatNumber(data.overTargetCount)} เมนู`}
              hint={`เป้าหมายไม่เกิน ${formatNumber(data.targetPercent)}%`}
              tone={data.overTargetCount > 0 ? 'warning' : 'success'}
            />
          </div>

          {data.salesDays === 0 ? (
            <Alert title="ช่วงนี้ยังไม่มียอดขาย">
              <p>เห็นต้นทุนและกำไรต่อจานได้แล้ว ส่วนกำไรรวมจะขึ้นเมื่อบันทึกยอดขาย</p>
            </Alert>
          ) : null}

          <ChipGroup label="แสดงเมนู" options={FILTERS} value={filter} onChange={setFilter} />

          <Card>
            <CardBody className="sm:overflow-x-auto">
              {sorted.length === 0 ? (
                <EmptyState title="ไม่มีเมนูที่ต้นทุนเกินเป้า" />
              ) : (
                <table className="table-stack w-full text-left text-sm sm:min-w-[820px]">
                  <thead className="text-text-secondary">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">เมนู</th>
                      <th className="py-2 pr-3 text-right font-semibold">ราคาขาย</th>
                      <th className="py-2 pr-3 text-right font-semibold">ต้นทุนต่อจาน</th>
                      <th className="py-2 pr-3 text-right font-semibold">ต้นทุน %</th>
                      <th className="py-2 pr-3 text-right font-semibold">กำไรต่อจาน</th>
                      <th className="py-2 pr-3 text-right font-semibold">ขายได้</th>
                      <th className="py-2 pr-3 text-right font-semibold">กำไรรวม</th>
                      {canSeeRecipes ? <th className="py-2 text-right font-semibold">สูตร</th> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60">
                    {sorted.map((row) => (
                      <tr key={row.recipeId}>
                        <td className="py-3 pr-3">
                          <span className="flex flex-col">
                            <span className="font-semibold text-text-primary">{row.name}</span>
                            <span className="text-xs font-normal text-text-secondary">
                              {formatNumber(row.ingredientCount)} วัตถุดิบ
                              {row.status === 'INACTIVE' ? ' · เลิกขายแล้ว' : ''}
                            </span>
                            {row.isCostIncomplete ? (
                              <span className="text-xs font-normal text-amber-700">ต้นทุนยังไม่ครบ มีวัตถุดิบที่ไม่มีราคา</span>
                            ) : null}
                          </span>
                        </td>
                        <td className="num py-3 pr-3 text-right" data-label="ราคาขาย">
                          {formatCurrency(row.sellingPrice)}
                        </td>
                        <td className="num py-3 pr-3 text-right" data-label="ต้นทุนต่อจาน">
                          {formatCurrency(row.cost)}
                        </td>
                        <td className="num py-3 pr-3 text-right" data-label="ต้นทุน %">
                          {row.costPercent === null ? (
                            '-'
                          ) : (
                            <Badge color={row.isOverTarget ? 'warning' : 'success'}>{percentText(row.costPercent)}</Badge>
                          )}
                        </td>
                        <td className="num py-3 pr-3 text-right" data-label="กำไรต่อจาน">
                          {formatCurrency(row.profit)}
                        </td>
                        <td className="num py-3 pr-3 text-right" data-label="ขายได้">
                          {formatNumber(row.soldQuantity)} จาน
                        </td>
                        <td className="num py-3 pr-3 text-right font-semibold" data-label="กำไรรวม">
                          {formatCurrency(row.soldProfit)}
                        </td>
                        {canSeeRecipes ? (
                          <td className="py-1 text-right">
                            <Link to={`/master-data/recipes?id=${row.recipeId}`} className="row-action text-primary">
                              ดูสูตร
                            </Link>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardBody>
          </Card>

          {worst ? (
            <Card>
              <CardBody className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold text-text-primary">
                    {worst.name} ต้นทุน {percentText(worst.costPercent)} เกินเป้า {formatNumber(data.targetPercent)}%
                  </span>
                  <span className="text-sm text-text-primary">
                    ถ้าใช้สูตรเดิม ราคาขายที่ได้ตามเป้าคือประมาณ {formatCurrency(worst.suggestedPrice ?? 0)} (ตอนนี้{' '}
                    {formatCurrency(worst.sellingPrice)})
                  </span>
                </div>
                {canEditRecipes ? <LinkButton to={`/master-data/recipes?id=${worst.recipeId}`}>ปรับราคาหรือสูตร</LinkButton> : null}
              </CardBody>
            </Card>
          ) : null}
          {data.otherAmount > 0 ? (
            <p className="px-1 text-xs text-text-secondary">
              ไม่รวมของที่ขายโดยไม่มีสูตร เช่น เครื่องดื่ม อีก {formatCurrency(data.otherAmount)} ในช่วง{' '}
              {formatCalendarDate(data.dateFrom)} ถึง {formatCalendarDate(data.dateTo)}
            </p>
          ) : null}
          {isSettingTarget ? <TargetModal current={data.targetPercent} onClose={() => setIsSettingTarget(false)} /> : null}
        </>
      )}
    </div>
  )
}

function TargetModal({ current, onClose }: { current: number; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [value, setValue] = useState(String(current))
  const [isSaving, setIsSaving] = useState(false)
  const percent = Number(value)
  const isValid = percent >= 1 && percent <= 100

  const save = async () => {
    setIsSaving(true)
    try {
      await recipesApi.setTarget(percent)
      await Promise.all(['reports', 'recipes'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })))
      toast.show('success', `ตั้งเป้าต้นทุนไม่เกิน ${formatNumber(percent)}% แล้ว`)
      onClose()
    } catch (error) {
      toast.show('error', getErrorMessage(error))
      setIsSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="ตั้งเป้าต้นทุนวัตถุดิบ"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button onClick={() => void save()} isLoading={isSaving} disabled={!isValid}>
            บันทึก
          </Button>
        </>
      }
    >
      <Input
        id="cost-target"
        label="ต้นทุนวัตถุดิบไม่เกินกี่ % ของราคาขาย"
        type="number"
        min="1"
        max="100"
        value={value}
        error={isValid ? undefined : 'ใส่ตัวเลข 1 ถึง 100'}
        hint="ใช้กับทุกเมนู เมนูที่เกินจะขึ้นเป็นสีเหลืองพร้อมราคาแนะนำ"
        onChange={(event) => setValue(event.target.value)}
      />
    </Modal>
  )
}
