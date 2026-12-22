import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { unitsApi } from '@/api/endpoints/units'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { ExportButton } from '@/components/ExportButton'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import { UNIT_TYPE_LABEL } from '@/constants/labels'
import { UNIT_TYPES, type Unit, type UnitType } from '@/types/entities'
import { PageHeader } from '@/components/PageHeader'
import { Alert } from '@/components/Alert'
import { useUnits } from '@/hooks/useMasterData'
import { FormModal } from '@/components/FormModal'
import { StatusBadge } from '@/components/StatusBadge'
import { EditAction } from '@/components/RowAction'
import { useCrudEditor } from '@/hooks/useCrudEditor'

const formSchema = z.object({
  code: z.string().min(1, 'กรุณากรอกรหัส'),
  name: z.string().min(1, 'กรุณากรอกชื่อ'),
  type: z.enum(UNIT_TYPES),
  conversionFactor: z.coerce.number().positive('ต้องมากกว่า 0').optional(),
})
type FormValues = z.infer<typeof formSchema>

const TYPE_OPTIONS = UNIT_TYPES.map((type) => ({ value: type, label: UNIT_TYPE_LABEL[type] }))

export function UnitsPage() {
  const canCreate = usePermission(PERMISSIONS.UNITS_CREATE)
  const canUpdate = usePermission(PERMISSIONS.UNITS_UPDATE)
  const canExport = usePermission(PERMISSIONS.UNITS_EXPORT)

  const { rows: data, isLoading, error: loadError, refetch } = useUnits({ fresh: true })

  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { type: 'WEIGHT' as UnitType } })
  const {
    register,
    formState: { errors },
  } = form
  const editor = useCrudEditor({
    form,
    emptyValues: { code: '', name: '', type: 'WEIGHT', conversionFactor: 1 },
    toValues: (unit: Unit) => ({ code: unit.code, name: unit.name, type: unit.type, conversionFactor: unit.conversionFactor }),
    create: unitsApi.create,
    update: (row, values) => unitsApi.update(row._id, { name: values.name, type: values.type, conversionFactor: values.conversionFactor }),
    changed: 'unitsChanged',
    createdMessage: 'สร้างหน่วยนับสำเร็จ',
  })
  const { openCreate, openEdit } = editor

  const columns: Array<DataTableColumn<Unit>> = [
    { key: 'code', header: 'รหัส', render: (row) => row.code },
    { key: 'name', header: 'ชื่อหน่วยนับ', render: (row) => row.name },
    { key: 'type', header: 'ประเภท', render: (row) => UNIT_TYPE_LABEL[row.type] },
    { key: 'status', header: 'สถานะ', render: (row) => <StatusBadge status={row.status} /> },
    ...(canUpdate
      ? [
          {
            key: 'actions',
            header: '',
            render: (row: Unit) => <EditAction onClick={() => openEdit(row)} />,
          } satisfies DataTableColumn<Unit>,
        ]
      : []),
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="หน่วยนับ"
        description="จัดการหน่วยนับวัตถุดิบ"
        actions={
          <>
            {canExport ? <ExportButton onExport={(format) => unitsApi.exportFile(format)} /> : null}
            {canCreate ? (
              <Button onClick={openCreate}>
                <Plus className="size-4" /> เพิ่มหน่วยนับ
              </Button>
            ) : null}
          </>
        }
      />

      <Alert title="ตัวคูณเทียบหน่วยมาตรฐาน ใช้กับหน่วยน้ำหนักและปริมาตรเท่านั้น">
        <ul className="list-disc pl-5">
          <li>ใช้แปลงหน่วยในกลุ่มเดียวกันอัตโนมัติ เช่น กรัม = 0.001 ของกิโลกรัม, มิลลิลิตร = 0.001 ของลิตร</li>
          <li>หน่วยมาตรฐานของกลุ่ม (กิโลกรัม, ลิตร) ให้ใส่ 1 ส่วนหน่วยนับชิ้นและอื่น ๆ ใส่ 1 ได้เลย</li>
          <li>
            ขนาดแพ็ค เช่น &quot;1 ลัง = 12 ขวด&quot; ไม่ต้องตั้งที่นี่ ให้ตั้งในแต่ละวัตถุดิบที่หน้า{' '}
            <Link to="/master-data/ingredients" className="font-medium text-primary hover:underline">
              วัตถุดิบ
            </Link>
          </li>
        </ul>
      </Alert>

      <DataTable
        columns={columns}
        rows={data ?? []}
        rowKey={(row) => row._id}
        isLoading={isLoading}
        error={loadError}
        onRetry={() => void refetch()}
        emptyMessage="ยังไม่มีหน่วยนับ"
      />

      <FormModal editor={editor} form={form} noun="หน่วยนับ">
        <Input label="รหัส" disabled={!editor.isNew} error={errors.code?.message} {...register('code')} />
        <Input label="ชื่อหน่วยนับ" error={errors.name?.message} {...register('name')} />
        <Select label="ประเภท" options={TYPE_OPTIONS} error={errors.type?.message} {...register('type')} />
        <Input
          label="ตัวคูณเทียบหน่วยมาตรฐาน (เฉพาะน้ำหนัก/ปริมาตร)"
          type="number"
          step="any"
          inputMode="decimal"
          hint="เช่น กรัม = 0.001 (ของกิโลกรัม), มิลลิลิตร = 0.001 (ของลิตร) หน่วยอื่นใส่ 1"
          error={errors.conversionFactor?.message}
          {...register('conversionFactor')}
        />
      </FormModal>
    </div>
  )
}
