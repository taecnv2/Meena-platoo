import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Trash2 } from 'lucide-react'
import { suppliersApi } from '@/api/endpoints/suppliers'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { ExportButton } from '@/components/ExportButton'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import type { Supplier } from '@/types/entities'
import { SupplierLink } from '@/components/DetailLink'
import { useEditParam } from '@/hooks/useEditParam'
import { PageHeader } from '@/components/PageHeader'
import { useSuppliers } from '@/hooks/useMasterData'
import { FormModal } from '@/components/FormModal'
import { StatusBadge } from '@/components/StatusBadge'
import { EditAction, RowAction } from '@/components/RowAction'
import { useCrudEditor } from '@/hooks/useCrudEditor'
import { useSaveAction } from '@/hooks/useSaveAction'

const formSchema = z.object({
  code: z.string().min(1, 'กรุณากรอกรหัส'),
  name: z.string().min(1, 'กรุณากรอกชื่อ'),
  contactName: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email('อีเมลไม่ถูกต้อง').optional().or(z.literal('')),
  address: z.string().optional(),
  creditDays: z.string().regex(/^\d*$/, 'ใส่เป็นจำนวนวัน').refine((value) => Number(value) <= 365, 'ไม่เกิน 365 วัน'),
  status: z.enum(['ACTIVE', 'INACTIVE']),
})
type FormValues = z.infer<typeof formSchema>

export function SuppliersPage() {
  const canCreate = usePermission(PERMISSIONS.SUPPLIERS_CREATE)
  const canUpdate = usePermission(PERMISSIONS.SUPPLIERS_UPDATE)
  const canExport = usePermission(PERMISSIONS.SUPPLIERS_EXPORT)
  const canDelete = usePermission(PERMISSIONS.SUPPLIERS_DELETE)
  const [deleting, setDeleting] = useState<Supplier | null>(null)

  const { rows: data, isLoading, isFetching, error: loadError, refetch } = useSuppliers({ fresh: true })

  const form = useForm<FormValues>({ resolver: zodResolver(formSchema) })
  const {
    register,
    formState: { errors },
  } = form
  /** An empty email box means no email; empty credit days mean paid on delivery. */
  const toPayload = (values: FormValues) => ({
    ...values,
    email: values.email || undefined,
    creditDays: values.creditDays === '' ? null : Number(values.creditDays),
  })
  const editor = useCrudEditor({
    form,
    emptyValues: { code: '', name: '', contactName: '', phone: '', email: '', address: '', creditDays: '', status: 'ACTIVE' },
    toValues: (supplier: Supplier) => ({
      code: supplier.code,
      name: supplier.name,
      contactName: supplier.contactName,
      phone: supplier.phone,
      email: supplier.email,
      address: supplier.address,
      creditDays: supplier.creditDays?.toString() ?? '',
      status: supplier.status,
    }),
    create: (values) => suppliersApi.create(toPayload(values)),
    update: (row, values) => {
      const { code: _code, ...rest } = toPayload(values)
      return suppliersApi.update(row._id, rest)
    },
    changed: 'suppliersChanged',
    createdMessage: 'สร้าง Supplier สำเร็จ',
  })
  const { openCreate, openEdit } = editor

  useEditParam(canUpdate && !isFetching ? data : undefined, openEdit)

  const { run: remove, isSaving: isDeleting } = useSaveAction({
    action: (supplier: Supplier) => suppliersApi.remove(supplier._id),
    success: (_result, supplier) => `ลบ Supplier ${supplier.name} แล้ว`,
    changed: ['suppliersChanged'],
    onSuccess: () => setDeleting(null),
  })

  const columns: Array<DataTableColumn<Supplier>> = [
    { key: 'code', header: 'รหัส', render: (row) => row.code },
    { key: 'name', header: 'ชื่อ Supplier', render: (row) => <SupplierLink id={row._id}>{row.name}</SupplierLink> },
    { key: 'contactName', header: 'ผู้ติดต่อ', render: (row) => row.contactName || '-' },
    { key: 'phone', header: 'เบอร์โทร', render: (row) => row.phone || '-' },
    { key: 'creditDays', header: 'เครดิต', render: (row) => (typeof row.creditDays === 'number' ? `${row.creditDays} วัน` : '-') },
    { key: 'status', header: 'สถานะ', render: (row) => <StatusBadge status={row.status} /> },
    ...(canUpdate || canDelete
      ? [
          {
            key: 'actions',
            header: '',
            render: (row: Supplier) => (
              <div className="flex items-center gap-4">
                {canUpdate ? <EditAction onClick={() => openEdit(row)} /> : null}
                {canDelete ? (
                  <RowAction icon={Trash2} tone="danger" onClick={() => setDeleting(row)}>
                    ลบ
                  </RowAction>
                ) : null}
              </div>
            ),
          } satisfies DataTableColumn<Supplier>,
        ]
      : []),
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Supplier"
        description="จัดการข้อมูล Supplier ที่ส่งวัตถุดิบให้ร้าน"
        actions={
          <>
            {canExport ? <ExportButton onExport={(format) => suppliersApi.exportFile(format)} /> : null}
            {canCreate ? (
              <Button onClick={openCreate}>
                <Plus className="size-4" /> เพิ่ม Supplier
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
        emptyMessage="ยังไม่มี Supplier"
      />

      <FormModal editor={editor} form={form} noun=" Supplier">
        <Input label="รหัส" disabled={!editor.isNew} error={errors.code?.message} {...register('code')} />
        <Input label="ชื่อ Supplier" error={errors.name?.message} {...register('name')} />
        <Input label="ผู้ติดต่อ" {...register('contactName')} />
        <Input label="เบอร์โทร" {...register('phone')} />
        <Input label="อีเมล" error={errors.email?.message} {...register('email')} />
        <Input label="ที่อยู่" {...register('address')} />
        <Input
          label="เครดิต (วัน)"
          inputMode="numeric"
          placeholder="เว้นว่าง = จ่ายตอนรับของ"
          hint="ใช้คิดวันครบกำหนดจ่ายให้ตอนทำบิล"
          error={errors.creditDays?.message}
          {...register('creditDays')}
        />
        {!editor.isNew ? (
          <Select
            label="สถานะ"
            options={[
              { value: 'ACTIVE', label: 'ใช้งาน' },
              { value: 'INACTIVE', label: 'ปิดใช้งาน' },
            ]}
            {...register('status')}
          />
        ) : null}
      </FormModal>

      <ConfirmDialog
        isOpen={deleting !== null}
        title="ลบ Supplier"
        message={`ลบ ${deleting?.code ?? ''} ${deleting?.name ?? ''} ออกจากระบบถาวร? ลบได้เฉพาะ Supplier ที่ยังไม่เคยมีใบสั่งซื้อ การรับสินค้า หรือบิล ถ้าเคยใช้แล้วให้เปลี่ยนสถานะเป็นปิดใช้งานแทน`}
        confirmLabel="ลบ"
        danger
        isLoading={isDeleting}
        onConfirm={() => {
          if (deleting) {
            void remove(deleting)
          }
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  )
}
