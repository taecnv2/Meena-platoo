import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus } from 'lucide-react'
import { rolesApi } from '@/api/endpoints/roles'
import { permissionsApi } from '@/api/endpoints/permissions'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { ExportButton } from '@/components/ExportButton'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import type { Role } from '@/types/entities'
import { PageHeader } from '@/components/PageHeader'
import { PERMISSION_MODULE_LABEL } from '@/constants/labels'
import { FormModal } from '@/components/FormModal'
import { StatusBadge } from '@/components/StatusBadge'
import { EditAction } from '@/components/RowAction'
import { useCrudEditor } from '@/hooks/useCrudEditor'

const formSchema = z.object({
  name: z.string().min(1, 'กรุณากรอกชื่อบทบาท'),
  description: z.string().optional(),
  permissions: z.array(z.string()),
  allZoneAccess: z.boolean().optional(),
})
type FormValues = z.infer<typeof formSchema>

export function RolesPage() {
  const canCreate = usePermission(PERMISSIONS.ROLES_CREATE)
  const canUpdate = usePermission(PERMISSIONS.ROLES_UPDATE)
  const canExport = usePermission(PERMISSIONS.ROLES_EXPORT)

  const { data: roles, isLoading, error: loadError, refetch } = useQuery({ queryKey: ['roles'], queryFn: rolesApi.list })
  const { data: permissions } = useQuery({ queryKey: ['permissions'], queryFn: permissionsApi.list })

  const permissionsByModule = useMemo(() => {
    const groups = new Map<string, typeof permissions>()
    for (const permission of permissions ?? []) {
      const list = groups.get(permission.module) ?? []
      list.push(permission)
      groups.set(permission.module, list)
    }
    return groups
  }, [permissions])

  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { permissions: [] } })
  const {
    control,
    register,
    formState: { errors },
  } = form
  const editor = useCrudEditor({
    form,
    emptyValues: { name: '', description: '', permissions: [], allZoneAccess: false },
    toValues: (role: Role) => ({
      name: role.name,
      description: role.description,
      permissions: role.permissions,
      allZoneAccess: role.allZoneAccess,
    }),
    create: rolesApi.create,
    update: (row, values) => rolesApi.update(row._id, values),
    changed: 'rolesChanged',
    createdMessage: 'สร้างบทบาทสำเร็จ',
  })
  const { openCreate, openEdit } = editor

  const columns: Array<DataTableColumn<Role>> = [
    { key: 'name', header: 'ชื่อบทบาท', render: (row) => row.name },
    { key: 'description', header: 'คำอธิบาย', render: (row) => row.description || '-' },
    { key: 'permissions', header: 'จำนวนสิทธิ์', render: (row) => row.permissions.length },
    { key: 'status', header: 'สถานะ', render: (row) => <StatusBadge status={row.status} /> },
    ...(canUpdate
      ? [
          {
            key: 'actions',
            header: '',
            render: (row: Role) => <EditAction onClick={() => openEdit(row)} />,
          } satisfies DataTableColumn<Role>,
        ]
      : []),
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="บทบาท"
        description="จัดการบทบาทและสิทธิ์การใช้งาน"
        actions={
          <>
            {canExport ? <ExportButton onExport={(format) => rolesApi.exportFile(format)} /> : null}
            {canCreate ? (
              <Button onClick={openCreate}>
                <Plus className="size-4" /> เพิ่มบทบาท
              </Button>
            ) : null}
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={roles ?? []}
        rowKey={(row) => row._id}
        isLoading={isLoading}
        error={loadError}
        onRetry={() => void refetch()}
        emptyMessage="ยังไม่มีบทบาท"
      />

      <FormModal editor={editor} form={form} noun="บทบาท">
        <Input label="ชื่อบทบาท" error={errors.name?.message} {...register('name')} />
        <Input label="คำอธิบาย" {...register('description')} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-5" {...register('allZoneAccess')} />
          เข้าถึงได้ทุกโซน (สำหรับเจ้าของร้าน)
        </label>
        <div>
          <p className="mb-1.5 text-sm font-medium text-text-primary">สิทธิ์การใช้งาน</p>
          <Controller
            control={control}
            name="permissions"
            render={({ field }) => (
              <div className="flex max-h-72 flex-col gap-3 overflow-y-auto rounded-lg border border-border p-3">
                {Array.from(permissionsByModule.entries()).map(([module, modulePermissions]) => (
                  <div key={module}>
                    <p className="mb-1 text-sm font-semibold text-text-secondary">{PERMISSION_MODULE_LABEL[module] ?? module}</p>
                    <div className="grid grid-cols-2 gap-1">
                      {(modulePermissions ?? []).map((permission) => (
                        <label key={permission._id} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="size-5"
                            checked={field.value.includes(permission.code)}
                            onChange={(event) => {
                              field.onChange(
                                event.target.checked
                                  ? [...field.value, permission.code]
                                  : field.value.filter((code) => code !== permission.code),
                              )
                            }}
                          />
                          {permission.name}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          />
        </div>
      </FormModal>
    </div>
  )
}
