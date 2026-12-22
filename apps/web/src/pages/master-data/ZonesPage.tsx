import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Pencil } from 'lucide-react'
import { zonesApi } from '@/api/endpoints/zones'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { Badge } from '@/components/Badge'
import { Modal } from '@/components/Modal'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { ExportButton } from '@/components/ExportButton'
import { useToast } from '@/components/Toast'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import { ZONE_TYPE_LABEL } from '@/constants/labels'
import { WAREHOUSE_ZONE_CODE } from '@/constants/zones'
import { ZONE_TYPES, type Zone, type ZoneType } from '@/types/entities'
import { PageHeader } from '@/components/PageHeader'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { useZones } from '@/hooks/useMasterData'
import { invalidateAfter } from '@/api/invalidation'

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
  const queryClient = useQueryClient()
  const toast = useToast()
  const canCreate = usePermission(PERMISSIONS.ZONES_CREATE)
  const canUpdate = usePermission(PERMISSIONS.ZONES_UPDATE)
  const canDisable = usePermission(PERMISSIONS.ZONES_DISABLE)
  const canExport = usePermission(PERMISSIONS.ZONES_EXPORT)
  const [editing, setEditing] = useState<Zone | 'new' | null>(null)

  const { rows: data, isLoading, error: loadError, refetch } = useZones({ fresh: true })

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { type: 'OTHER' as ZoneType, allowReceiving: false } })

  const openCreate = () => {
    reset({ name: '', code: '', type: 'OTHER', description: '', allowReceiving: false })
    setEditing('new')
  }
  const openEdit = (zone: Zone) => {
    reset({ name: zone.name, code: zone.code, type: zone.type, description: zone.description, allowReceiving: canReceive(zone) })
    setEditing(zone)
  }

  const isWarehouse = editing !== null && editing !== 'new' && editing.code === WAREHOUSE_ZONE_CODE

  const onSubmit = async (values: FormValues) => {
    try {
      if (editing === 'new') {
        await zonesApi.create(values)
        toast.show('success', 'สร้างโซน สำเร็จ')
      } else if (editing) {
        await zonesApi.update(editing._id, {
          name: values.name,
          type: values.type,
          description: values.description,
          // The WAREHOUSE flag is fixed (always receives), so leave it untouched.
          ...(isWarehouse ? {} : { allowReceiving: values.allowReceiving ?? false }),
        })
        toast.show('success', 'บันทึกการแก้ไขสำเร็จ')
      }
      await invalidateAfter(queryClient, 'zonesChanged')
      setEditing(null)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    }
  }

  const [deactivating, setDeactivating] = useState<Zone | null>(null)

  /** Turning off asks first (it locks people out / hides the zone); turning back on does not. */
  const requestToggleStatus = (zone: Zone) => {
    if (zone.status === 'ACTIVE') {
      setDeactivating(zone)
    } else {
      void toggleStatus(zone)
    }
  }

  const toggleStatus = async (zone: Zone) => {
    try {
      await zonesApi.setStatus(zone._id, zone.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE')
      await invalidateAfter(queryClient, 'zonesChanged')
      toast.show('success', 'อัปเดตสถานะสำเร็จ')
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    }
  }

  const columns: Array<DataTableColumn<Zone>> = [
    { key: 'code', header: 'รหัส', render: (row) => row.code },
    { key: 'name', header: 'ชื่อโซน', render: (row) => row.name },
    { key: 'type', header: 'ประเภท', render: (row) => ZONE_TYPE_LABEL[row.type] },
    {
      key: 'receiving',
      header: 'รับสินค้าจาก Supplier',
      render: (row) => (canReceive(row) ? <Badge color="info">รับสินค้าได้</Badge> : '-'),
    },
    { key: 'status', header: 'สถานะ', render: (row) => <Badge color={row.status === 'ACTIVE' ? 'success' : 'gray'}>{row.status === 'ACTIVE' ? 'ใช้งาน' : 'ปิดใช้งาน'}</Badge> },
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          {canUpdate ? (
            <button type="button" className="row-action text-primary" onClick={() => openEdit(row)}>
              <Pencil className="size-4" /> แก้ไข
            </button>
          ) : null}
          {canDisable ? (
            <button type="button" className="row-action text-text-secondary" onClick={() => requestToggleStatus(row)}>
              {row.status === 'ACTIVE' ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
            </button>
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

      <DataTable columns={columns} rows={data ?? []} rowKey={(row) => row._id} isLoading={isLoading} error={loadError} onRetry={() => void refetch()} emptyMessage="ยังไม่มีโซน" />

      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} isDirty={isDirty} title={editing === 'new' ? 'เพิ่มโซน' : 'แก้ไขโซน'}>
        <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="flex flex-col gap-4">
          <Input label="ชื่อโซน" error={errors.name?.message} {...register('name')} />
          <Input label="รหัส" disabled={editing !== 'new'} error={errors.code?.message} {...register('code')} />
          <Select label="ประเภท" options={TYPE_OPTIONS} error={errors.type?.message} {...register('type')} />
          <Input label="คำอธิบาย" {...register('description')} />
          <div className="flex flex-col gap-1">
            <label className="flex items-start gap-2 text-sm text-text-primary">
              <input
                type="checkbox"
                className="mt-0.5 size-5 accent-primary"
                disabled={isWarehouse}
                {...register('allowReceiving')}
              />
              รับสินค้าจาก Supplier เข้าโซนนี้ได้โดยตรง
            </label>
            <span className="pl-6 text-sm text-text-secondary">
              {isWarehouse
                ? 'คลังสินค้าหลักรับสินค้าได้เสมอ'
                : 'เช่น ห้องเย็น ที่รับของจาก Supplier เข้าโดยตรง และให้โซนอื่นเบิกจากที่นี่ได้'}
            </span>
          </div>
          <Button type="submit" isLoading={isSubmitting}>
            บันทึก
          </Button>
        </form>
      </Modal>
      <ConfirmDialog
        isOpen={deactivating !== null}
        title="ปิดใช้งานโซน"
        message={`ปิดใช้งานโซน ${deactivating?.name ?? ''}? โซนนี้จะไม่ให้เลือกในงานใหม่ (รับ เบิก โอน ตรวจนับ) สต๊อกและประวัติเดิมยังอยู่ครบ เปิดใช้งานกลับได้ภายหลัง`}
        confirmLabel="ปิดใช้งาน"
        danger
        onConfirm={() => {
          if (deactivating) {
            void toggleStatus(deactivating)
          }
          setDeactivating(null)
        }}
        onCancel={() => setDeactivating(null)}
      />
    </div>
  )
}
