import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus } from 'lucide-react'
import { transfersApi } from '@/api/endpoints/transfers'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Select } from '@/components/Select'
import { SearchableSelect } from '@/components/SearchableSelect'
import { Input } from '@/components/Input'
import { UnitSelect } from '@/components/UnitSelect'
import { Badge } from '@/components/Badge'
import { Modal } from '@/components/Modal'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { DateRangeFilter } from '@/components/DateRangeFilter'
import { ExportButton } from '@/components/ExportButton'
import { useToast } from '@/components/Toast'
import { usePermission } from '@/hooks/usePermission'
import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import { PERMISSIONS } from '@/constants/permissions'
import { TRANSFER_STATUS_LABEL } from '@/constants/labels'
import { formatShortDateTime } from '@/utils/calendarDate'
import { formatCurrency, formatQuantity } from '@/utils/format'
import type { DateRangeValue } from '@/utils/dateRange'
import type { Transfer } from '@/types/entities'
import { useUserNames } from '@/hooks/useUserNames'
import { useUsableStock } from '@/hooks/useUsableStock'
import { getUnitOptions } from '@/utils/units'
import { buildUnitNameByCode, getBaseUnitName, useResetUnitOnIngredientChange } from './components/inventoryFormat'
import { PageHeader } from '@/components/PageHeader'

const formSchema = z.object({
  fromZoneId: z.string().min(1, 'กรุณาเลือกโซนต้นทาง'),
  toZoneId: z.string().min(1, 'กรุณาเลือกโซนปลายทาง'),
  ingredientId: z.string().min(1, 'กรุณาเลือกวัตถุดิบ'),
  quantity: z.coerce.number().positive('กรุณากรอกจำนวนที่มากกว่า 0'),
  unitId: z.string().optional(),
})
type FormValues = z.infer<typeof formSchema>

export function TransfersPage() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const userNames = useUserNames()
  const canCreate = usePermission(PERMISSIONS.TRANSFER_CREATE)
  const canExport = usePermission(PERMISSIONS.TRANSFER_EXPORT)
  const accessibleZoneIds = useAccessibleZoneIds()
  const [isCreating, setIsCreating] = useState(false)
  const [dateRange, setDateRange] = useState<DateRangeValue>({ dateFrom: null, dateTo: null })

  const { data: transfers, isLoading, error: loadError, refetch } = useQuery({
    queryKey: ['transfers', dateRange.dateFrom, dateRange.dateTo],
    queryFn: () =>
      transfersApi.list({
        dateFrom: dateRange.dateFrom ?? undefined,
        dateTo: dateRange.dateTo ?? undefined,
      }),
  })
  const { data: zones } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list })
  const { data: ingredients } = useQuery({ queryKey: ['ingredients'], queryFn: ingredientsApi.list })
  const { data: units } = useQuery({ queryKey: ['units'], queryFn: unitsApi.list })

  const zoneMap = useMemo(() => new Map((zones ?? []).map((z) => [z._id, z.name])), [zones])
  const ingredientMap = useMemo(() => new Map((ingredients ?? []).map((i) => [i._id, i])), [ingredients])
  const unitNameByCode = useMemo(() => buildUnitNameByCode(units), [units])
  const accessibleZones = (zones ?? []).filter((z) => !accessibleZoneIds || accessibleZoneIds.includes(z._id))

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { unitId: '' } })

  const fromZoneId = watch('fromZoneId') ?? ''
  const { isLoaded, stockById } = useUsableStock(isCreating ? fromZoneId : '')
  const selectedIngredient = ingredientMap.get(watch('ingredientId') ?? '')
  const quantity = Number(watch('quantity')) || 0
  useResetUnitOnIngredientChange(selectedIngredient, units, (unitId) => setValue('unitId', unitId))

  const factor = getUnitOptions(selectedIngredient, units).find((option) => option.unitId === watch('unitId'))?.factor ?? 1
  const available = selectedIngredient ? (stockById.get(selectedIngredient._id) ?? 0) : 0
  const remaining = Math.round((available - quantity * factor) * 10000) / 10000
  const baseUnit = getBaseUnitName(selectedIngredient, units)
  const value = quantity * factor * (selectedIngredient?.defaultCost ?? 0)
  const isTooMuch = isLoaded && Boolean(selectedIngredient) && remaining < 0

  const openCreate = () => {
    reset({ fromZoneId: '', toZoneId: '', ingredientId: '', quantity: 0, unitId: '' })
    setIsCreating(true)
  }

  const onSubmit = async (values: FormValues) => {
    if (isTooMuch) {
      return
    }
    try {
      await transfersApi.create({
        fromZoneId: values.fromZoneId,
        toZoneId: values.toZoneId,
        items: [{ ingredientId: values.ingredientId, quantity: values.quantity, unitId: values.unitId || undefined }],
      })
      toast.show('success', 'โอนสินค้าสำเร็จ')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['transfers'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['stock-movements'] }),
      ])
      setIsCreating(false)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    }
  }

  const columns: Array<DataTableColumn<Transfer>> = [
    { key: 'date', header: 'วันที่', className: 'whitespace-nowrap', render: (row) => formatShortDateTime(row.createdAt) },
    { key: 'from', header: 'จาก', render: (row) => zoneMap.get(row.fromZoneId) ?? '-' },
    { key: 'to', header: 'ถึง', render: (row) => zoneMap.get(row.toZoneId) ?? '-' },
    {
      key: 'items',
      header: 'รายการ',
      render: (row) =>
        row.items
          .map(
            (item) =>
              `${ingredientMap.get(item.ingredientId)?.name ?? '-'} (${formatQuantity(item.quantity, unitNameByCode.get(item.unit) ?? item.unit)})`,
          )
          .join(', '),
    },
    { key: 'value', header: 'มูลค่า', className: 'num', render: (row) => (row.totalCost ? formatCurrency(row.totalCost) : '-') },
    { key: 'performedBy', header: 'ผู้โอน', className: 'whitespace-nowrap', render: (row) => userNames.get(row.performedBy) ?? '-' },
    {
      key: 'status',
      header: 'สถานะ',
      render: (row) => (
        <Badge color={row.status === 'COMPLETED' ? 'success' : row.status === 'CANCELLED' ? 'gray' : 'warning'}>
          {TRANSFER_STATUS_LABEL[row.status]}
        </Badge>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="โอนสินค้า"
        description="โอนวัตถุดิบระหว่างโซน โดยตรง"
        actions={
          <>
            {canExport ? (
              <ExportButton
                onExport={(format) =>
                  transfersApi.exportFile(format, {
                    dateFrom: dateRange.dateFrom ?? undefined,
                    dateTo: dateRange.dateTo ?? undefined,
                  })
                }
              />
            ) : null}
            {canCreate ? (
              <Button onClick={openCreate}>
                <Plus className="size-4" /> โอนสินค้า
              </Button>
            ) : null}
          </>
        }
      />

      <DateRangeFilter value={dateRange} onChange={setDateRange} />

      <DataTable columns={columns} rows={transfers ?? []} rowKey={(row) => row._id} isLoading={isLoading} error={loadError} onRetry={() => void refetch()} emptyMessage="ยังไม่มีการโอนสินค้า" />

      <Modal isOpen={isCreating} onClose={() => setIsCreating(false)} isDirty={isDirty} title="โอนสินค้า">
        <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="flex flex-col gap-4">
          <Select
            label="โซนต้นทาง"
            placeholder="เลือกโซนต้นทาง"
            options={accessibleZones.map((z) => ({ value: z._id, label: z.name }))}
            error={errors.fromZoneId?.message}
            {...register('fromZoneId')}
          />
          <Select
            label="โซนปลายทาง"
            placeholder="เลือกโซนปลายทาง"
            options={(zones ?? []).map((z) => ({ value: z._id, label: z.name }))}
            error={errors.toZoneId?.message}
            {...register('toZoneId')}
          />
          <SearchableSelect
            label="วัตถุดิบ"
            placeholder="เลือกวัตถุดิบ"
            options={(ingredients ?? []).map((i) => ({ value: i._id, label: `${i.name} (${i.code})` }))}
            error={errors.ingredientId?.message}
            {...register('ingredientId')}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input label="จำนวน" type="number" step="0.01" inputMode="decimal" error={errors.quantity?.message} {...register('quantity')} />
            <UnitSelect
              ingredient={selectedIngredient}
              units={units}
              quantity={quantity}
              value={watch('unitId')}
              {...register('unitId')}
            />
          </div>
          {selectedIngredient && isLoaded ? (
            <p className={isTooMuch ? 'text-sm font-medium text-danger' : 'text-sm text-text-secondary'} role={isTooMuch ? 'alert' : undefined}>
              {available <= 0
                ? 'โซนต้นทางไม่มีของรายการนี้'
                : isTooMuch
                  ? `เกินของที่มี โซนต้นทางมี ${formatQuantity(available, baseUnit)}`
                  : `โซนต้นทางมี ${formatQuantity(available, baseUnit)}${quantity > 0 ? ` · จะเหลือ ${formatQuantity(remaining, baseUnit)}` : ''}${value > 0 ? ` · มูลค่า ${formatCurrency(value)}` : ''}`}
            </p>
          ) : null}
          <Button type="submit" isLoading={isSubmitting} disabled={isTooMuch}>
            บันทึกการโอน
          </Button>
        </form>
      </Modal>
    </div>
  )
}
