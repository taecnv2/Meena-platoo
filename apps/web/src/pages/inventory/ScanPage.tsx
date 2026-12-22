import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { barcodesApi, type IngredientBarcode } from '@/api/endpoints/barcodes'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { inventoryApi } from '@/api/endpoints/inventory'
import { stockCountsApi } from '@/api/endpoints/stockCounts'
import { suppliersApi } from '@/api/endpoints/suppliers'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { getErrorMessage } from '@/api/errors'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ChipGroup } from '@/components/ChipGroup'
import { ErrorState } from '@/components/ErrorState'
import { IngredientAdder } from '@/components/IngredientAdder'
import { Input } from '@/components/Input'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { QuantityStepper } from '@/components/QuantityStepper'
import { Select } from '@/components/Select'
import { useToast } from '@/components/Toast'
import { STOCK_OUT_REASON_LABEL } from '@/constants/labels'
import { PERMISSIONS } from '@/constants/permissions'
import { WAREHOUSE_ZONE_CODE } from '@/constants/zones'
import { useAuth } from '@/features/auth/AuthContext'
import { BarcodeCamera } from '@/features/scan/BarcodeCamera'
import { BarcodeListModal } from '@/features/scan/BarcodeListModal'
import { LinkBarcodeModal } from '@/features/scan/LinkBarcodeModal'
import { normalizeBarcode } from '@/features/scan/barcode'
import { usePermission } from '@/hooks/usePermission'
import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import { formatFactor, formatNumber } from '@/utils/format'
import { getUnitOptions } from '@/utils/units'
import { STOCK_OUT_REASONS, type StockOutReason } from '@/types/entities'

type Mode = 'IN' | 'OUT' | 'COUNT'

/** A case and a loose bottle of the same item stay separate lines, as they were scanned. */
interface ScanLine {
  ingredientId: string
  unitId: string
  quantity: string
}

const MODE_TEXT: Record<Mode, { label: string; zone: string; list: string; save: string }> = {
  IN: { label: 'รับเข้า', zone: 'รับเข้าโซน', list: 'ของที่รับในบิลนี้', save: 'บันทึกรับสินค้า' },
  OUT: { label: 'จ่าย', zone: 'จ่ายจากโซน', list: 'ของที่จะจ่าย', save: 'บันทึกจ่ายสินค้า' },
  COUNT: { label: 'ตรวจนับ', zone: 'โซนที่นับ', list: 'ของที่นับได้', save: 'ส่งผลตรวจนับ' },
}

const sameLine = (a: ScanLine, b: { ingredientId: string; unitId: string }) => a.ingredientId === b.ingredientId && a.unitId === b.unitId

function readLines(key: string): ScanLine[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as ScanLine[] | null
    return Array.isArray(saved) ? saved.filter((line) => line.ingredientId && line.unitId && typeof line.quantity === 'string') : []
  } catch {
    return []
  }
}

export function ScanPage() {
  const { user } = useAuth()
  const canCount = usePermission(PERMISSIONS.STOCK_COUNT_CREATE)
  const [mode, setMode] = useState<Mode>('IN')
  const modes = (['IN', 'OUT', ...(canCount ? ['COUNT'] : [])] as Mode[]).map((value) => ({ value, label: MODE_TEXT[value].label }))

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <PageHeader title="สแกนบาร์โค้ด" description="ยิงซ้ำเพื่อเพิ่มจำนวน ของสดที่ไม่มีบาร์โค้ดพิมพ์ชื่อเพิ่มได้" />
      <ChipGroup label="จะทำอะไร" options={modes} value={mode} onChange={setMode} />
      {user ? <ScanSession key={mode} mode={mode} draftKey={`meena.scan.${user.id}.${mode}`} /> : null}
    </div>
  )
}

function ScanSession({ mode, draftKey }: { mode: Mode; draftKey: string }) {
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const accessibleZoneIds = useAccessibleZoneIds()
  const canLink = usePermission(PERMISSIONS.INGREDIENTS_BARCODE)
  const [lines, setLines] = useState<ScanLine[]>(() => readLines(draftKey))
  const [zoneChoice, setZoneChoice] = useState('')
  const [reason, setReason] = useState<StockOutReason>('KITCHEN_USE')
  const [supplierId, setSupplierId] = useState('')
  const [typedCode, setTypedCode] = useState('')
  const [found, setFound] = useState<IngredientBarcode | null>(null)
  const [unknownCode, setUnknownCode] = useState<string | null>(null)
  const [isListOpen, setIsListOpen] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const text = MODE_TEXT[mode]

  const barcodesQuery = useQuery({ queryKey: ['barcodes'], queryFn: barcodesApi.list })
  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })
  const { data: zones } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  const { data: suppliers } = useQuery({ queryKey: ['suppliers'], queryFn: suppliersApi.list, enabled: mode === 'IN' })
  const ingredientMap = useMemo(() => new Map((ingredients ?? []).map((row) => [row._id, row])), [ingredients])

  useEffect(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify(lines))
    } catch {
      // Private mode or storage full: scanning still works, only the draft is lost.
    }
  }, [lines, draftKey])

  if (barcodesQuery.error && !barcodesQuery.data) {
    return <ErrorState error={barcodesQuery.error} onRetry={() => void barcodesQuery.refetch()} />
  }
  if (!barcodesQuery.data || !ingredients || !units || !zones) {
    return <LoadingState />
  }
  const barcodes = barcodesQuery.data

  const zoneOptions = zones
    .filter((zone) => zone.status === 'ACTIVE' && (!accessibleZoneIds || accessibleZoneIds.includes(zone._id)))
    .filter((zone) => mode !== 'IN' || zone.code === WAREHOUSE_ZONE_CODE || zone.allowReceiving)
  const zoneId =
    zoneChoice ||
    (mode === 'IN' ? zoneOptions.find((zone) => zone.code === WAREHOUSE_ZONE_CODE)?._id : undefined) ||
    (zoneOptions.length === 1 ? zoneOptions[0]._id : '')

  const unitOf = (line: { ingredientId: string; unitId: string }) => {
    const options = getUnitOptions(ingredientMap.get(line.ingredientId), units)
    return { unit: options.find((option) => option.unitId === line.unitId) ?? options[0], base: options[0] }
  }
  const describe = (barcode: IngredientBarcode) => {
    const { unit, base } = unitOf(barcode)
    return {
      name: ingredientMap.get(barcode.ingredientId)?.name ?? 'วัตถุดิบที่ถูกลบ',
      unit: unit && base ? `1 สแกน = ${formatFactor(unit.factor)} ${base.name}` : '',
    }
  }

  /** Newest on top, so what was just scanned is always in sight. */
  const add = (item: { ingredientId: string; unitId: string }) =>
    setLines((prev) => {
      const current = prev.find((line) => sameLine(line, item))
      const quantity = String((Number(current?.quantity) || 0) + 1)
      return [{ ingredientId: item.ingredientId, unitId: item.unitId, quantity }, ...prev.filter((line) => !sameLine(line, item))]
    })

  const scan = (raw: string) => {
    const code = normalizeBarcode(raw)
    if (!code || unknownCode) {
      return
    }
    const match = barcodes.find((barcode) => barcode.code === code)
    if (match && ingredientMap.has(match.ingredientId)) {
      setFound(match)
      add(match)
    } else {
      setFound(null)
      setUnknownCode(code)
    }
  }

  const submitTyped = (event: FormEvent) => {
    event.preventDefault()
    scan(typedCode)
    setTypedCode('')
  }

  const isBad = (line: ScanLine) => line.quantity.trim() === '' || (mode === 'COUNT' ? !(Number(line.quantity) >= 0) : !(Number(line.quantity) > 0))

  const save = async () => {
    setShowErrors(true)
    if (!zoneId || lines.length === 0 || lines.some(isBad)) {
      return
    }
    setIsSaving(true)
    const items = lines.map((line) => ({ ingredientId: line.ingredientId, unitId: line.unitId, quantity: Number(line.quantity) }))
    try {
      if (mode === 'IN') {
        await inventoryApi.stockInBulk({ zoneId, supplierId: supplierId || undefined, items })
        toast.show('success', `รับสินค้า ${formatNumber(items.length)} รายการแล้ว`)
      } else if (mode === 'OUT') {
        await inventoryApi.stockOutBulk({ zoneId, reason, items })
        toast.show('success', `จ่ายสินค้า ${formatNumber(items.length)} รายการแล้ว`)
      } else {
        // A count is one number per ingredient, so cases and loose bottles are added up.
        const totals = new Map<string, number>()
        for (const line of lines) {
          const base = Number(line.quantity) * (unitOf(line).unit?.factor ?? 1)
          totals.set(line.ingredientId, Math.round(((totals.get(line.ingredientId) ?? 0) + base) * 10000) / 10000)
        }
        const count = await stockCountsApi.create({
          zoneId,
          items: [...totals].map(([ingredientId, actualQuantity]) => ({ ingredientId, actualQuantity })),
        })
        toast.show('success', `ส่งผลตรวจนับ ${count.code} แล้ว รออนุมัติ`)
        localStorage.removeItem(draftKey)
        await queryClient.invalidateQueries({ queryKey: ['stock-counts'] })
        navigate(`/stock-counts/${count._id}`)
        return
      }
      setLines([])
      setFound(null)
      setShowErrors(false)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsSaving(false)
      await Promise.all(
        ['stock-movements', 'inventory', 'dashboard', 'ingredients'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      )
    }
  }

  return (
    <>
      <BarcodeCamera onCode={scan} />
      <form onSubmit={submitTyped} className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            id="typed-barcode"
            label="เครื่องยิงบาร์โค้ด หรือพิมพ์เลข"
            autoComplete="off"
            inputMode="numeric"
            placeholder="แตะช่องนี้แล้วยิงได้เลย"
            value={typedCode}
            onChange={(event) => setTypedCode(event.target.value)}
          />
        </div>
        <Button type="submit" variant="secondary" disabled={!typedCode.trim()}>
          เพิ่ม
        </Button>
      </form>

      {found ? (
        <Alert tone="success" title={`เจอแล้ว: ${describe(found).name}`}>
          <p>{describe(found).unit}</p>
        </Alert>
      ) : null}
      {unknownCode && !canLink ? (
        <Alert tone="warning" title={`ยังไม่รู้จักบาร์โค้ด ${unknownCode}`}>
          <p>พิมพ์ชื่อของด้านล่างเพื่อเพิ่มเองได้ แล้วให้หัวหน้าจับคู่บาร์โค้ดนี้ให้</p>
          <button type="button" className="min-h-11 w-fit font-medium underline" onClick={() => setUnknownCode(null)}>
            สแกนต่อ
          </button>
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          id="scan-zone"
          label={text.zone}
          placeholder="เลือกโซน"
          options={zoneOptions.map((zone) => ({ value: zone._id, label: zone.name }))}
          value={zoneId}
          error={showErrors && !zoneId ? 'กรุณาเลือกโซน' : undefined}
          onChange={(event) => setZoneChoice(event.target.value)}
        />
        {mode === 'IN' ? (
          <Select
            id="scan-supplier"
            label="Supplier (ไม่ใส่ก็ได้)"
            placeholder="ไม่ระบุ"
            options={(suppliers ?? []).filter((row) => row.status === 'ACTIVE').map((row) => ({ value: row._id, label: row.name }))}
            value={supplierId}
            onChange={(event) => setSupplierId(event.target.value)}
          />
        ) : mode === 'OUT' ? (
          <Select
            id="scan-reason"
            label="จ่ายเพื่อ"
            options={STOCK_OUT_REASONS.map((value) => ({ value, label: STOCK_OUT_REASON_LABEL[value] }))}
            value={reason}
            onChange={(event) => setReason(event.target.value as StockOutReason)}
          />
        ) : null}
      </div>

      <h2 className="px-1 font-semibold text-text-primary">{text.list}</h2>
      {lines.length === 0 ? (
        <p className={showErrors ? 'px-1 text-sm text-danger' : 'px-1 text-sm text-text-secondary'}>ยังไม่มีรายการ สแกนหรือพิมพ์ชื่อเพื่อเพิ่ม</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {lines.map((line) => {
            const { unit, base } = unitOf(line)
            const name = ingredientMap.get(line.ingredientId)?.name ?? 'วัตถุดิบที่ถูกลบ'
            const quantity = Number(line.quantity) || 0
            return (
              <li key={`${line.ingredientId}|${line.unitId}`} className="glass flex items-center justify-between gap-2 rounded-2xl py-3 pl-4 pr-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold text-text-primary">{name}</span>
                  <span className="num text-sm text-text-secondary">
                    {formatNumber(quantity)} {unit?.name}
                    {unit && base && !unit.isBase ? ` = ${formatFactor(quantity * unit.factor)} ${base.name}` : ''}
                  </span>
                </div>
                <QuantityStepper
                  label={`จำนวน ${name}`}
                  className="w-36 shrink-0"
                  value={line.quantity}
                  isInvalid={showErrors && isBad(line)}
                  onChange={(value) => setLines((prev) => prev.map((row) => (sameLine(row, line) ? { ...row, quantity: value } : row)))}
                />
                <button
                  type="button"
                  aria-label={`ลบ ${name}`}
                  className="flex size-11 shrink-0 items-center justify-center rounded-xl text-danger hover:bg-danger-light"
                  onClick={() => setLines((prev) => prev.filter((row) => !sameLine(row, line)))}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <Card className="relative z-10">
        <CardBody>
          <IngredientAdder
            ingredients={ingredients}
            excludeIds={[]}
            label="ไม่มีบาร์โค้ด พิมพ์ชื่อ"
            onAdd={(ingredient) => add({ ingredientId: ingredient._id, unitId: ingredient.baseUnitId })}
          />
        </CardBody>
      </Card>

      <Button size="lg" onClick={() => void save()} isLoading={isSaving}>
        {lines.length > 0 ? `${text.save} ${formatNumber(lines.length)} รายการ` : text.save}
      </Button>
      <p className="text-center text-xs text-text-secondary">
        {mode === 'IN'
          ? 'ใช้ราคาเฉลี่ยในระบบ ถ้าต้องใส่ราคา เลขบิล หรือวันหมดอายุเอง ใช้หน้ารับสินค้า'
          : mode === 'COUNT'
            ? 'ของที่ไม่ได้สแกน สต๊อกจะไม่เปลี่ยน'
            : 'รายการที่สแกนเก็บในเครื่องนี้จนกว่าจะบันทึก'}
      </p>
      {canLink ? (
        <Button variant="ghost" onClick={() => setIsListOpen(true)}>
          บาร์โค้ดที่จับคู่ไว้ {formatNumber(barcodes.length)} รายการ
        </Button>
      ) : null}

      {unknownCode && canLink ? (
        <LinkBarcodeModal
          code={unknownCode}
          ingredients={ingredients}
          units={units}
          onClose={() => setUnknownCode(null)}
          onLinked={(barcode) => {
            setUnknownCode(null)
            setFound(barcode)
            add(barcode)
          }}
        />
      ) : null}
      {isListOpen ? <BarcodeListModal barcodes={barcodes} describe={describe} onClose={() => setIsListOpen(false)} /> : null}
    </>
  )
}
