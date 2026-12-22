import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { procurementApi, type PriceComparisonRow } from '@/api/endpoints/procurement'
import { suppliersApi } from '@/api/endpoints/suppliers'
import { unitsApi } from '@/api/endpoints/units'
import { getErrorMessage } from '@/api/errors'
import { Alert } from '@/components/Alert'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { SearchableSelect } from '@/components/SearchableSelect'
import { useToast } from '@/components/Toast'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import { getBaseUnitName } from '@/pages/inventory/components/inventoryFormat'
import { formatCurrency, formatDate, formatNumber } from '@/utils/format'
import { PriceChart } from './components/PriceChart'

/** Checked for colour-blind separation as a set; suppliers beyond these are in the table only. */
const LINE_COLORS = ['#2563eb', '#c2410c', '#0d9488', '#9333ea']
const DAYS_PER_MONTH = 30

const highestIncrease = (row: PriceComparisonRow) => Math.max(0, ...row.suppliers.map((supplier) => supplier.changePercent ?? 0))

export function PriceComparisonPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const canEditRules = usePermission(PERMISSIONS.INGREDIENTS_UPDATE)
  const [isSaving, setIsSaving] = useState(false)

  const { data: rows, isLoading, error, refetch } = useQuery({ queryKey: ['procurement', 'prices'], queryFn: procurementApi.prices })
  const { data: settings } = useQuery({ queryKey: ['procurement', 'settings'], queryFn: procurementApi.settings })
  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })
  const { data: suppliers } = useQuery({ queryKey: ['suppliers'], queryFn: suppliersApi.list })
  const ingredientMap = useMemo(() => new Map((ingredients ?? []).map((row) => [row._id, row])), [ingredients])
  const supplierMap = useMemo(() => new Map((suppliers ?? []).map((row) => [row._id, row])), [suppliers])

  const alertPercent = settings?.priceAlertPercent ?? 10
  const raised = (rows ?? []).filter((row) => highestIncrease(row) >= alertPercent).sort((a, b) => highestIncrease(b) - highestIncrease(a))
  const selectedId = params.get('ingredientId') ?? ''
  // Without a choice, open the one worth looking at: the biggest increase, else one with a choice of suppliers.
  const row =
    rows?.find((item) => item.ingredientId === selectedId) ??
    raised[0] ??
    rows?.find((item) => item.suppliers.length > 1) ??
    rows?.[0]

  if (isLoading) {
    return <LoadingState />
  }
  if (!rows) {
    return <ErrorState error={error} onRetry={() => void refetch()} />
  }

  const select = (ingredientId: string) => setParams({ ingredientId }, { replace: true })
  const ingredient = row ? ingredientMap.get(row.ingredientId) : undefined
  const unitName = getBaseUnitName(ingredient, units)
  const nameOf = (supplierId: string) => supplierMap.get(supplierId)?.name ?? '-'
  // Colours are dealt by supplier id, so a new price never repaints the lines.
  const charted = [...(row?.suppliers.slice(0, LINE_COLORS.length) ?? [])].sort((a, b) => a.supplierId.localeCompare(b.supplierId))
  const cheapest = row?.suppliers.find((supplier) => supplierMap.get(supplier.supplierId)?.status === 'ACTIVE')
  const usual = row?.suppliers.find((supplier) => supplier.supplierId === row.supplierId)
  const monthlySaving =
    row && cheapest && usual ? (usual.lastCost - cheapest.lastCost) * row.averageDailyUsage * DAYS_PER_MONTH : 0
  const isCheapestPreferred = Boolean(cheapest && ingredient?.preferredSupplierId === cheapest.supplierId)

  const preferCheapest = async () => {
    if (!row || !cheapest) {
      return
    }
    setIsSaving(true)
    try {
      await procurementApi.updateSettings({
        items: [{ ingredientId: row.ingredientId, preferredSupplierId: cheapest.supplierId }],
      })
      await Promise.all(['ingredients', 'procurement'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })))
      toast.show('success', `ตั้ง ${nameOf(cheapest.supplierId)} เป็นเจ้าประจำของ ${ingredient?.name ?? ''} แล้ว`)
    } catch (saveError) {
      toast.show('error', getErrorMessage(saveError))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="เทียบราคา Supplier" description="ราคาที่ซื้อจริงย้อนหลัง 180 วัน จากการรับสินค้าที่ระบุ Supplier และราคา" />

      {!row ? (
        <Card>
          <EmptyState title="ยังไม่มีราคาให้เทียบ" description="เริ่มเห็นข้อมูลเมื่อรับสินค้าพร้อมระบุ Supplier และราคา" />
        </Card>
      ) : (
        <>
          {raised.length > 0 ? (
            <Alert tone="warning" title={`แพงขึ้นตั้งแต่ ${formatNumber(alertPercent)}% มี ${formatNumber(raised.length)} รายการ`}>
              <div className="flex flex-wrap gap-2">
                {raised.slice(0, 6).map((item) => (
                  <button
                    key={item.ingredientId}
                    type="button"
                    onClick={() => select(item.ingredientId)}
                    className="min-h-11 rounded-full border border-warning-border bg-white/80 px-4 font-medium hover:bg-white"
                  >
                    {ingredientMap.get(item.ingredientId)?.name ?? '-'} +{formatNumber(highestIncrease(item))}%
                  </button>
                ))}
              </div>
            </Alert>
          ) : null}

          <div className="relative z-20 max-w-md">
            <SearchableSelect
              id="price-ingredient"
              label="วัตถุดิบ"
              options={rows.map((item) => ({ value: item.ingredientId, label: ingredientMap.get(item.ingredientId)?.name ?? '-' }))}
              value={row.ingredientId}
              onChange={(event) => (event.target.value ? select(event.target.value) : undefined)}
            />
          </div>

          <Card>
            <CardBody className="flex flex-col gap-5">
              <h2 className="text-lg font-semibold text-text-primary">
                {ingredient?.name ?? '-'} <span className="text-sm font-normal text-text-secondary">ราคาต่อ{unitName}</span>
              </h2>
              <PriceChart
                label={`กราฟราคาซื้อ ${ingredient?.name ?? ''} แยกตาม Supplier`}
                series={charted.map((supplier, index) => ({
                  id: supplier.supplierId,
                  name: nameOf(supplier.supplierId),
                  color: LINE_COLORS[index],
                  points: supplier.history,
                }))}
              />
              <div className="sm:overflow-x-auto">
                <table className="table-stack w-full text-left text-sm sm:min-w-[640px]">
                  <thead className="text-text-secondary">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Supplier</th>
                      <th className="py-2 pr-3 font-semibold">ราคาล่าสุด</th>
                      <th className="py-2 pr-3 font-semibold">ซื้อล่าสุด</th>
                      <th className="py-2 pr-3 font-semibold">เฉลี่ย 3 ครั้งก่อน</th>
                      <th className="py-2 font-semibold">เทียบเจ้าที่ถูกสุด</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60">
                    {row.suppliers.map((supplier) => {
                      const gap = cheapest ? supplier.lastCost - cheapest.lastCost : 0
                      return (
                        <tr key={supplier.supplierId}>
                          <td className="py-3 pr-3">
                            <span className="flex flex-wrap items-center gap-2 font-medium text-text-primary">
                              {nameOf(supplier.supplierId)}
                              {ingredient?.preferredSupplierId === supplier.supplierId ? <Badge color="info">เจ้าประจำ</Badge> : null}
                              {supplierMap.get(supplier.supplierId)?.status === 'INACTIVE' ? <Badge>ปิดใช้งาน</Badge> : null}
                            </span>
                          </td>
                          <td className="py-3 pr-3" data-label="ราคาล่าสุด">
                            <span className="flex flex-wrap items-center justify-end gap-2 sm:justify-start">
                              <span className="num font-semibold">{formatCurrency(supplier.lastCost)}</span>
                              {supplier.changePercent ? (
                                <Badge
                                  color={supplier.changePercent < 0 ? 'success' : supplier.changePercent >= alertPercent ? 'danger' : 'warning'}
                                >
                                  {supplier.changePercent > 0 ? 'แพงขึ้น' : 'ถูกลง'} {formatNumber(Math.abs(supplier.changePercent))}%
                                </Badge>
                              ) : null}
                            </span>
                          </td>
                          <td className="py-3 pr-3" data-label="ซื้อล่าสุด">
                            {formatDate(supplier.lastAt)}
                          </td>
                          <td className="num py-3 pr-3" data-label="เฉลี่ย 3 ครั้งก่อน">
                            {supplier.averageBefore === null ? 'ซื้อครั้งแรก' : formatCurrency(supplier.averageBefore)}
                          </td>
                          <td className="py-3" data-label="เทียบเจ้าที่ถูกสุด">
                            {supplier.supplierId === cheapest?.supplierId ? (
                              <Badge color="success">ถูกสุด</Badge>
                            ) : (
                              <span className="num">
                                {gap >= 0 ? '+' : '-'}
                                {formatCurrency(Math.abs(gap))}
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-prose text-sm text-text-primary">
                  {row.suppliers.length < 2
                    ? 'เคยซื้อจากเจ้าเดียว จึงยังไม่มีราคาเจ้าอื่นให้เทียบ'
                    : monthlySaving > 0 && cheapest && usual
                      ? `ถ้าเปลี่ยนจาก ${nameOf(usual.supplierId)} มาซื้อ ${nameOf(cheapest.supplierId)} จะประหยัดได้ประมาณ ${formatCurrency(Math.round(monthlySaving))} ต่อเดือน ตามที่ใช้อยู่ตอนนี้`
                      : 'เจ้าที่ซื้ออยู่ราคาถูกสุดแล้ว หรือยังไม่มีประวัติการใช้พอให้คิดเงินที่ประหยัดได้'}
                </p>
                {canEditRules && cheapest && row.suppliers.length > 1 && !isCheapestPreferred ? (
                  <Button onClick={() => void preferCheapest()} isLoading={isSaving}>
                    ตั้งเจ้าที่ถูกสุดเป็นเจ้าประจำ
                  </Button>
                ) : null}
              </div>
            </CardBody>
          </Card>
        </>
      )}
    </div>
  )
}
