import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus } from 'lucide-react'
import { zonesApi } from '@/api/endpoints/zones'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { Badge } from '@/components/Badge'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { ExportButton } from '@/components/ExportButton'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import { ZONE_TYPE_LABEL } from '@/constants/labels'
import { WAREHOUSE_ZONE_CODE } from '@/constants/zones'
import { ZONE_TYPES, type Zone, type ZoneType } from '@/types/entities'
import { PageHeader } from '@/components/PageHeader'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { useZones } from '@/hooks/useMasterData'
import { FormModal } from '@/components/FormModal'
import { StatusBadge } from '@/components/StatusBadge'
import { EditAction, RowAction } from '@/components/RowAction'
import { useCrudEditor } from '@/hooks/useCrudEditor'
import { useSaveAction } from '@/hooks/useSaveAction'

const formSchema = z.object({
  name: z.string().min(1, 'กรุณากรอกชื่อ'),
  code: z.string().min(1, 'กรุณากรอกรหัส'),
  type: z.enum(ZONE_TYPES),
  description: z.string().optional(),
  allowReceiving: z.boolean().optional(),
})
type FormValues = z.infer<typeof formSchema>

const TYPE_OPTIONS = ZONE_TYPES.map((type) => ({ value: type, label: ZONE_TYPE_LABEL[type] }))

/** The central WAREHOUSE always accepts supplier deliveries, regardless of its flag. */
const canReceive = (zone: Zone) => zone.code === WAREHOUSE_ZONE_CODE || Boolean(zone.allowReceiving)

export function ZonesPage() {
  const canCreate = usePermission(PERMISSIONS.ZONES_CREATE)
  const canUpdate = usePermission(PERMISSIONS.ZONES_UPDATE)
  const canDisable = usePermission(PERMISSIONS.ZONES_DISABLE)
  const canExport = usePermission(PERMISSIONS.ZONES_EXPORT)

  const { rows: data, isLoading, error: loadError, refetch } = useZones({ fresh: true })

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { type: 'OTHER' as ZoneType, allowReceiving: false },
  })
  const {
    register,
    formState: { errors },
  } = form
  const editor = useCrudEditor({
    form,
    emptyValues: { name: '', code: '', type: 'OTHER', description: '', allowReceiving: false },
    toValues: (zone: Zone) => ({
      name: zone.name,
      code: zone.code,
      type: zone.type,
      description: zone.description,
      allowReceiving: canReceive(zone),
    }),
    create: zonesApi.create,
    update: (row, values) =>
      zonesApi.update(row._id, {
        name: values.name,
        type: values.type,
        description: values.description,
        // The WAREHOUSE flag is fixed (always receives), so leave it untouched.
        ...(row.code === WAREHOUSE_ZONE_CODE ? {} : { allowReceiving: values.allowReceiving ?? false }),
      }),
    changed: 'zonesChanged',
    createdMessage: 'สร้างโซน สำเร็จ',
  })
  const { openCreate, openEdit } = editor

  const isWarehouse = editor.row?.code === WAREHOUSE_ZONE_CODE

  const [deactivating, setDeactivating] = useState<Zone | null>(null)

  /** Turning off asks first (it locks people out / hides the zone); turning back on does not. */
  const requestToggleStatus = (zone: Zone) => {
    if (zone.status === 'ACTIVE') {
      setDeactivating(zone)
    } else {
      void toggleStatus(zone)
    }
  }

  const { run: toggleStatus, isSaving: isToggling } = useSaveAction({
    action: (zone: Zone) => zonesApi.setStatus(zone._id, zone.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'),
    success: 'อัปเดตสถานะสำเร็จ',
    changed: ['zonesChanged'],
    onSuccess: () => setDeactivating(null),
  })

  const columns: Array<DataTableColumn<Zone>> = [
    { key: 'code', header: 'รหัส', render: (row) => row.code },
    { key: 'name', header: 'ชื่อโซน', render: (row) => row.name },
    { key: 'type', header: 'ประเภท', render: (row) => ZONE_TYPE_LABEL[row.type] },
    {
      key: 'receiving',
      header: 'รับสินค้าจาก Supplier',
      render: (row) => (canReceive(row) ? <Badge color="info">รับสินค้าได้</Badge> : '-'),
    },
    { key: 'status', header: 'สถานะ', render: (row) => <StatusBadge status={row.status} /> },
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          {canUpdate ? <EditAction onClick={() => openEdit(row)} /> : null}
          {canDisable ? (
            <RowAction tone="muted" disabled={isToggling} onClick={() => requestToggleStatus(row)}>
              {row.status === 'ACTIVE' ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
            </RowAction>
          ) : null}
        </div>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="โซน"
        description="จัดการโซนของร้าน (สามารถเพิ่มโซนใหม่ได้ตามต้องการ)"
        actions={
          <>
            {canExport ? <ExportButton onExport={(format) => zonesApi.exportFile(format)} /> : null}
            {canCreate ? (
              <Button onClick={openCreate}>
                <Plus className="size-4" /> เพิ่มโซน
              </Button>
            ) : null}
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={data ?? []}
        rowKey={(row) => row._id}
        isLoading={isLoading}
        error={loadError}
        onRetry={() => void refetch()}
        emptyMessage="ยังไม่มีโซน"
      />

      <FormModal editor={editor} form={form} noun="โซน">
        <Input label="ชื่อโซน" error={errors.name?.message} {...register('name')} />
        <Input label="รหัส" disabled={!editor.isNew} error={errors.code?.message} {...register('code')} />
        <Select label="ประเภท" options={TYPE_OPTIONS} error={errors.type?.message} {...register('type')} />
        <Input label="คำอธิบาย" {...register('description')} />
        <div className="flex flex-col gap-1">
          <label className="flex items-start gap-2 text-sm text-text-primary">
            <input type="checkbox" className="mt-0.5 size-5 accent-primary" disabled={isWarehouse} {...register('allowReceiving')} />
            รับสินค้าจาก Supplier เข้าโซนนี้ได้โดยตรง
          </label>
          <span className="pl-6 text-sm text-text-secondary">
            {isWarehouse
              ? 'คลังสินค้าหลักรับสินค้าได้เสมอ'
              : 'เช่น ห้องเย็น ที่รับของจาก Supplier เข้าโดยตรง และให้โซนอื่นเบิกจากที่นี่ได้'}
          </span>
        </div>
      </FormModal>
      <ConfirmDialog
        isOpen={deactivating !== null}
        isLoading={isToggling}
        title="ปิดใช้งานโซน"
        message={`ปิดใช้งานโซน ${deactivating?.name ?? ''}? โซนนี้จะไม่ให้เลือกในงานใหม่ (รับ เบิก โอน ตรวจนับ) สต๊อกและประวัติเดิมยังอยู่ครบ เปิดใช้งานกลับได้ภายหลัง`}
        confirmLabel="ปิดใช้งาน"
        danger
        onConfirm={() => {
          if (deactivating) {
            void toggleStatus(deactivating)
          }
        }}
        onCancel={() => setDeactivating(null)}
      />
    </div>
  )
}
