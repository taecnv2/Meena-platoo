import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus } from 'lucide-react'
import { categoriesApi } from '@/api/endpoints/categories'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { ExportButton } from '@/components/ExportButton'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import type { Category } from '@/types/entities'
import { PageHeader } from '@/components/PageHeader'
import { useCategories } from '@/hooks/useMasterData'
import { FormModal } from '@/components/FormModal'
import { StatusBadge } from '@/components/StatusBadge'
import { EditAction } from '@/components/RowAction'
import { useCrudEditor } from '@/hooks/useCrudEditor'

const formSchema = z.object({
  code: z.string().min(1, 'กรุณากรอกรหัส'),
  name: z.string().min(1, 'กรุณากรอกชื่อ'),
  description: z.string().optional(),
})
type FormValues = z.infer<typeof formSchema>

export function CategoriesPage() {
  const canCreate = usePermission(PERMISSIONS.CATEGORIES_CREATE)
  const canUpdate = usePermission(PERMISSIONS.CATEGORIES_UPDATE)
  const canExport = usePermission(PERMISSIONS.CATEGORIES_EXPORT)

  const { rows: data, isLoading, error: loadError, refetch } = useCategories({ fresh: true })

  const form = useForm<FormValues>({ resolver: zodResolver(formSchema) })
  const {
    register,
    formState: { errors },
  } = form
  const editor = useCrudEditor({
    form,
    emptyValues: { code: '', name: '', description: '' },
    toValues: (category: Category) => ({ code: category.code, name: category.name, description: category.description }),
    create: categoriesApi.create,
    update: (row, values) => categoriesApi.update(row._id, { name: values.name, description: values.description }),
    changed: 'categoriesChanged',
    createdMessage: 'สร้างหมวดหมู่สำเร็จ',
  })
  const { openCreate, openEdit } = editor

  const columns: Array<DataTableColumn<Category>> = [
    { key: 'code', header: 'รหัส', render: (row) => row.code },
    { key: 'name', header: 'ชื่อหมวดหมู่', render: (row) => row.name },
    { key: 'status', header: 'สถานะ', render: (row) => <StatusBadge status={row.status} /> },
    ...(canUpdate
      ? [
          {
            key: 'actions',
            header: '',
            render: (row: Category) => <EditAction onClick={() => openEdit(row)} />,
          } satisfies DataTableColumn<Category>,
        ]
      : []),
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="หมวดหมู่"
        description="จัดการหมวดหมู่วัตถุดิบ"
        actions={
          <>
            {canExport ? <ExportButton onExport={(format) => categoriesApi.exportFile(format)} /> : null}
            {canCreate ? (
              <Button onClick={openCreate}>
                <Plus className="size-4" /> เพิ่มหมวดหมู่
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
        emptyMessage="ยังไม่มีหมวดหมู่"
      />

      <FormModal editor={editor} form={form} noun="หมวดหมู่">
        <Input label="รหัส" disabled={!editor.isNew} error={errors.code?.message} {...register('code')} />
        <Input label="ชื่อหมวดหมู่" error={errors.name?.message} {...register('name')} />
        <Input label="คำอธิบาย" {...register('description')} />
      </FormModal>
    </div>
  )
}
