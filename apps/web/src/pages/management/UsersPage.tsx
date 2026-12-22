import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, KeyRound } from 'lucide-react'
import { usersApi } from '@/api/endpoints/users'
import { rolesApi } from '@/api/endpoints/roles'
import { getErrorMessage } from '@/api/errors'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { Modal } from '@/components/Modal'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { ExportButton } from '@/components/ExportButton'
import { useToast } from '@/components/Toast'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import type { UserAccount } from '@/types/entities'
import { PageHeader } from '@/components/PageHeader'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { useZones } from '@/hooks/useMasterData'
import { FormModal } from '@/components/FormModal'
import { Badge } from '@/components/Badge'
import { StatusBadge } from '@/components/StatusBadge'
import { EditAction, RowAction } from '@/components/RowAction'
import { useCrudEditor } from '@/hooks/useCrudEditor'
import { useSaveAction } from '@/hooks/useSaveAction'
import { describeZoneAccess } from './zoneAccess'

const createSchema = z.object({
  username: z.string().min(3, 'อย่างน้อย 3 ตัวอักษร'),
  email: z.string().email('อีเมลไม่ถูกต้อง'),
  name: z.string().min(1, 'กรุณากรอกชื่อ'),
  roleId: z.string().min(1, 'กรุณาเลือกบทบาท'),
  zoneIds: z.array(z.string()).optional(),
})
type CreateFormValues = z.infer<typeof createSchema>

export function UsersPage() {
  const toast = useToast()
  const canCreate = usePermission(PERMISSIONS.USERS_CREATE)
  const canUpdate = usePermission(PERMISSIONS.USERS_UPDATE)
  const canDisable = usePermission(PERMISSIONS.USERS_DISABLE)
  const canExport = usePermission(PERMISSIONS.USERS_EXPORT)
  const [resettingUser, setResettingUser] = useState<UserAccount | null>(null)
  const [newPassword, setNewPassword] = useState('')

  const { data: users, isLoading, error: loadError, refetch } = useQuery({ queryKey: ['users'], queryFn: usersApi.list })
  const { data: roles } = useQuery({ queryKey: ['roles'], queryFn: rolesApi.list })
  const { rows: zones, names: zoneMap } = useZones()
  const { data: defaultPasswordInfo } = useQuery({
    queryKey: ['users', 'default-password'],
    queryFn: usersApi.getDefaultPassword,
    enabled: canCreate,
  })

  const roleById = useMemo(() => new Map((roles ?? []).map((r) => [r._id, r])), [roles])

  const form = useForm<CreateFormValues>({ resolver: zodResolver(createSchema) })
  const {
    register,
    control,
    formState: { errors },
  } = form
  const editor = useCrudEditor({
    form,
    emptyValues: { username: '', email: '', name: '', roleId: '', zoneIds: [] },
    toValues: (user: UserAccount) => ({
      username: user.username,
      email: user.email,
      name: user.name,
      roleId: user.roleId,
      zoneIds: user.zoneIds,
    }),
    create: usersApi.create,
    update: (row, values) => {
      const { username: _username, ...rest } = values
      return usersApi.update(row._id, rest)
    },
    changed: 'usersChanged',
    createdMessage: 'สร้างผู้ใช้งานสำเร็จ',
  })
  const { openCreate, openEdit } = editor

  const [deactivating, setDeactivating] = useState<UserAccount | null>(null)

  /** Turning off asks first (it locks people out / hides the zone); turning back on does not. */
  const requestToggleStatus = (user: UserAccount) => {
    if (user.status === 'ACTIVE') {
      setDeactivating(user)
    } else {
      void toggleStatus(user)
    }
  }

  const { run: toggleStatus, isSaving: isToggling } = useSaveAction({
    action: (user: UserAccount) => usersApi.setStatus(user._id, user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'),
    success: 'อัปเดตสถานะสำเร็จ',
    changed: ['usersChanged'],
    onSuccess: () => setDeactivating(null),
  })

  const handleResetPassword = async () => {
    if (!resettingUser || newPassword.length < 8) return
    try {
      await usersApi.resetPassword(resettingUser._id, newPassword)
      toast.show('success', 'ตั้งรหัสผ่านใหม่สำเร็จ')
      setResettingUser(null)
      setNewPassword('')
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    }
  }

  const columns: Array<DataTableColumn<UserAccount>> = [
    { key: 'username', header: 'ชื่อผู้ใช้งาน', render: (row) => row.username },
    { key: 'name', header: 'ชื่อ-นามสกุล', render: (row) => row.name },
    { key: 'role', header: 'บทบาท', render: (row) => roleById.get(row.roleId)?.name ?? '-' },
    {
      key: 'zones',
      header: 'โซน',
      render: (row) => {
        const access = describeZoneAccess(row.zoneIds, roleById.get(row.roleId), zoneMap)
        return access.isMissing ? <Badge color="warning">{access.text}</Badge> : access.text
      },
    },
    { key: 'status', header: 'สถานะ', render: (row) => <StatusBadge status={row.status} /> },
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          {canUpdate ? <EditAction onClick={() => openEdit(row)} /> : null}
          {canUpdate ? (
            <RowAction icon={KeyRound} tone="muted" onClick={() => setResettingUser(row)}>
              รีเซ็ตรหัสผ่าน
            </RowAction>
          ) : null}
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
        title="ผู้ใช้งาน"
        description="จัดการผู้ใช้งาน บทบาท และโซนที่เข้าถึงได้"
        actions={
          <>
            {canExport ? <ExportButton onExport={(format) => usersApi.exportFile(format)} /> : null}
            {canCreate ? (
              <Button onClick={openCreate}>
                <Plus className="size-4" /> เพิ่มผู้ใช้งาน
              </Button>
            ) : null}
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={users ?? []}
        rowKey={(row) => row._id}
        isLoading={isLoading}
        error={loadError}
        onRetry={() => void refetch()}
        emptyMessage="ยังไม่มีผู้ใช้งาน"
      />

      <FormModal editor={editor} form={form} noun="ผู้ใช้งาน">
        <Input label="ชื่อผู้ใช้งาน" disabled={!editor.isNew} error={errors.username?.message} {...register('username')} />
        <Input label="อีเมล" error={errors.email?.message} {...register('email')} />
        <Input label="ชื่อ-นามสกุล" error={errors.name?.message} {...register('name')} />
        {editor.isNew ? (
          <p className="rounded-lg bg-primary/5 p-3 text-sm text-text-secondary">
            ระบบจะกำหนดรหัสผ่านเริ่มต้นให้อัตโนมัติเป็น{' '}
            <span className="font-mono font-semibold">{defaultPasswordInfo?.password ?? '...'}</span> กรุณาแจ้งให้ผู้ใช้งานใหม่ทราบ
            ระบบจะบังคับให้เปลี่ยนรหัสผ่านในการเข้าสู่ระบบครั้งแรก
          </p>
        ) : null}
        <Select
          label="บทบาท"
          placeholder="เลือกบทบาท"
          options={(roles ?? []).map((r) => ({ value: r._id, label: r.name }))}
          error={errors.roleId?.message}
          {...register('roleId')}
        />
        <div>
          <p className="mb-1.5 text-sm font-medium text-text-primary">โซนที่เข้าถึงได้</p>
          <p className="mb-2 text-sm text-text-secondary">
            ไม่ติ๊กเลย = ใช้งานโซนใดไม่ได้ และรายงานตามโซนจะว่าง (ยกเว้นบทบาทที่เข้าถึงได้ทุกโซน)
          </p>
          <Controller
            control={control}
            name="zoneIds"
            render={({ field }) => (
              <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                {(zones ?? []).map((zone) => (
                  <label key={zone._id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={field.value?.includes(zone._id) ?? false}
                      onChange={(event) => {
                        const current = field.value ?? []
                        field.onChange(event.target.checked ? [...current, zone._id] : current.filter((id) => id !== zone._id))
                      }}
                    />
                    {zone.name}
                  </label>
                ))}
              </div>
            )}
          />
        </div>
      </FormModal>

      <Modal isOpen={resettingUser !== null} onClose={() => setResettingUser(null)} title="รีเซ็ตรหัสผ่าน">
        <div className="flex flex-col gap-4">
          <Input
            label="รหัสผ่านใหม่"
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            hint="อย่างน้อย 8 ตัวอักษร ผู้ใช้งานจะต้องเปลี่ยนรหัสผ่านนี้ในการเข้าสู่ระบบครั้งถัดไป"
          />
          <Button disabled={newPassword.length < 8} onClick={() => void handleResetPassword()}>
            บันทึกรหัสผ่านใหม่
          </Button>
        </div>
      </Modal>
      <ConfirmDialog
        isOpen={deactivating !== null}
        isLoading={isToggling}
        title="ปิดใช้งานผู้ใช้"
        message={`ปิดใช้งานผู้ใช้ ${deactivating?.username ?? ''}? ผู้ใช้นี้จะเข้าสู่ระบบไม่ได้จนกว่าจะเปิดใช้งานอีกครั้ง ข้อมูลที่เคยบันทึกไว้ยังอยู่ครบ`}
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
