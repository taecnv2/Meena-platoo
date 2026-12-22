import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { API_URL } from '@/api/axiosClient'
import {
  LINE_SEND_TIMES,
  lineApi,
  type LineAudience,
  type LineOverview,
  type LineRecipient,
  type LineSettings,
  type LineTopic,
} from '@/api/endpoints/line'
import { getErrorMessage } from '@/api/errors'
import { Alert } from '@/components/Alert'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ChipGroup } from '@/components/ChipGroup'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { ErrorState } from '@/components/ErrorState'
import { Input } from '@/components/Input'
import { LoadingState } from '@/components/LoadingState'
import { Modal } from '@/components/Modal'
import { PageHeader } from '@/components/PageHeader'
import { useToast } from '@/components/Toast'
import { addDays, formatCalendarDate, today } from '@/utils/calendarDate'
import { formatDateTime } from '@/utils/format'
import { invalidateAfter } from '@/api/invalidation'

const TOPICS: Array<{ value: LineTopic; label: string; hint: string }> = [
  { value: 'SALES', label: 'ยอดขายและต้นทุน', hint: 'ขายได้เท่าไร ต้นทุนวัตถุดิบกี่ %' },
  { value: 'REORDER', label: 'ของที่ควรสั่ง', hint: 'รายการที่ต้องสั่งวันนี้' },
  { value: 'EXPIRY', label: 'ของใกล้หมดอายุ', hint: 'ของที่ใกล้หมดอายุและที่หมดแล้ว' },
  { value: 'OVERUSE', label: 'ใช้เกินสูตร', hint: 'ส่งเฉพาะวันที่มีการตรวจนับ' },
  { value: 'APPROVALS', label: 'งานรออนุมัติ', hint: 'ใบเบิก ใบสั่งซื้อ ของเสีย ตรวจนับ' },
]

const AUDIENCE_TEXT: Record<LineAudience, { label: string; hint: string }> = {
  OWNER: { label: 'เจ้าของร้าน', hint: 'เห็นยอดเงินทุกเรื่อง' },
  PURCHASING: { label: 'ทีมจัดซื้อ', hint: 'ไม่ส่งยอดขาย ต้นทุน และใช้เกินสูตร' },
}

/** The API's address as LINE must reach it from outside. */
const webhookUrl = () => `${new URL(API_URL, window.location.origin).toString().replace(/\/$/, '')}/line/webhook`

export function LineSettingsPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['line'],
    queryFn: lineApi.overview,
    // While a chat waits to be connected, notice it without a reload.
    refetchInterval: (query) => (query.state.data?.recipients.some((row) => row.linkCode) ? 5_000 : false),
  })

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="สรุปประจำวันเข้า LINE" description="รู้สถานะร้านทุกวันโดยไม่ต้องเปิดระบบ" />
      {isLoading ? <LoadingState /> : !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : <LineSetup overview={data} />}
    </div>
  )
}

function LineSetup({ overview }: { overview: LineOverview }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<LineSettings>(overview.settings)
  const [isSaving, setIsSaving] = useState(false)
  const [isAdding, setIsAdding] = useState(false)

  const { data: sections } = useQuery({ queryKey: ['line', 'preview', draft.sendTime], queryFn: () => lineApi.preview(draft.sendTime) })
  const shown = (sections ?? []).filter((section) => draft.topics.includes(section.topic))
  const isEvening = draft.sendTime === '22:30'

  const save = async () => {
    setIsSaving(true)
    try {
      setDraft(await lineApi.updateSettings(draft))
      await invalidateAfter(queryClient, 'lineChanged')
      toast.show('success', draft.isEnabled ? `บันทึกแล้ว จะเริ่มส่งรอบ ${draft.sendTime} น. ถัดไป` : 'บันทึกแล้ว ยังปิดการส่งอยู่')
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <>
      {!overview.isConfigured ? (
        <Alert tone="warning" title="ยังไม่ได้เชื่อมบัญชี LINE ของร้าน">
          <ol className="flex list-decimal flex-col gap-1 pl-4">
            <li>สร้าง LINE Official Account และเปิดใช้ Messaging API</li>
            <li>ให้ผู้ดูแลระบบใส่ LINE_CHANNEL_ACCESS_TOKEN และ LINE_CHANNEL_SECRET ในเซิร์ฟเวอร์</li>
            <li>
              ตั้ง Webhook URL ใน LINE Developers เป็น <span className="num break-all font-semibold">{webhookUrl()}</span> แล้วเปิด Use webhook
              และเปิดให้บอตเข้ากลุ่มได้
            </li>
          </ol>
          <p>ระหว่างนี้เลือกเรื่องและเวลาไว้ก่อนได้</p>
        </Alert>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardBody className="flex flex-col gap-2">
              <h2 className="font-semibold text-text-primary">ส่งอะไรบ้าง</h2>
              <div className="flex flex-col divide-y divide-slate-200/70">
                {TOPICS.map((topic) => (
                  <label key={topic.value} className="flex items-center gap-3 py-2">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0"
                      checked={draft.topics.includes(topic.value)}
                      onChange={(event) =>
                        setDraft((prev) => ({
                          ...prev,
                          topics: TOPICS.map((row) => row.value).filter((value) =>
                            value === topic.value ? event.target.checked : prev.topics.includes(value),
                          ),
                        }))
                      }
                    />
                    <span className="flex flex-col">
                      <span className="text-sm font-semibold text-text-primary">{topic.label}</span>
                      <span className="text-sm text-text-secondary">{topic.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="flex flex-col gap-3">
              <h2 className="font-semibold text-text-primary">ส่งเมื่อไร</h2>
              <ChipGroup
                label="เวลาที่ส่ง"
                options={LINE_SEND_TIMES.map((value) => ({ value, label: `${value} น.` }))}
                value={draft.sendTime}
                onChange={(sendTime) => setDraft((prev) => ({ ...prev, sendTime }))}
              />
              <p className="text-sm text-text-secondary">{isEvening ? 'สรุปของวันนั้นหลังปิดร้าน' : 'สรุปของเมื่อวาน'}</p>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="flex flex-col gap-2">
              <h2 className="font-semibold text-text-primary">ส่งให้ใคร</h2>
              {overview.recipients.length === 0 ? (
                <p className="py-2 text-sm text-text-secondary">ยังไม่มีผู้รับ เพิ่มได้ทั้งแชทส่วนตัวและกลุ่ม</p>
              ) : (
                <ul className="flex flex-col divide-y divide-slate-200/70">
                  {overview.recipients.map((recipient) => (
                    <RecipientRow key={recipient._id} recipient={recipient} isConfigured={overview.isConfigured} />
                  ))}
                </ul>
              )}
              <div>
                <Button variant="secondary" onClick={() => setIsAdding(true)}>
                  <Plus className="size-4" />
                  เพิ่มผู้รับ
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardBody className="flex flex-col gap-4">
            <h2 className="font-semibold text-text-primary">ตัวอย่างข้อความ</h2>
            <div className="flex flex-col gap-2 rounded-2xl bg-sky-100 p-3">
              <span className="text-xs text-slate-700">Meena Inventory · {draft.sendTime} น.</span>
              <div className="flex flex-col gap-3 rounded-xl bg-white p-4 text-sm text-text-primary">
                <span className="font-bold">สรุปร้าน {formatCalendarDate(isEvening ? today() : addDays(today(), -1))}</span>
                {!sections ? (
                  <LoadingState />
                ) : shown.length === 0 ? (
                  <span className="text-text-secondary">เลือกเรื่องที่จะส่งอย่างน้อย 1 เรื่อง</span>
                ) : (
                  shown.map((section) => (
                    <span key={section.topic} className="flex flex-col gap-0.5">
                      <span className="font-semibold">{section.title}</span>
                      {section.detail ? <span className="whitespace-pre-line text-slate-700">{section.detail}</span> : null}
                    </span>
                  ))
                )}
              </div>
            </div>
            <p className="text-xs text-text-secondary">ข้อมูลจริงของร้านตอนนี้ ทีมจัดซื้อจะไม่เห็นยอดขาย ต้นทุน และใช้เกินสูตร</p>
            <label className="flex items-center gap-3 text-sm font-semibold text-text-primary">
              <input
                type="checkbox"
                className="size-5"
                checked={draft.isEnabled}
                onChange={(event) => setDraft((prev) => ({ ...prev, isEnabled: event.target.checked }))}
              />
              เปิดส่งทุกวัน
            </label>
            <Button size="lg" onClick={() => void save()} isLoading={isSaving} disabled={draft.isEnabled && draft.topics.length === 0}>
              บันทึกการตั้งค่า
            </Button>
          </CardBody>
        </Card>
      </div>

      {isAdding ? <AddRecipientModal onClose={() => setIsAdding(false)} /> : null}
    </>
  )
}

function RecipientRow({ recipient, isConfigured }: { recipient: LineRecipient; isConfigured: boolean }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState<'TEST' | 'CODE' | 'REMOVE' | null>(null)
  const [isRemoving, setIsRemoving] = useState(false)
  const audience = AUDIENCE_TEXT[recipient.audience]

  const run = async (action: 'TEST' | 'CODE' | 'REMOVE', task: () => Promise<unknown>, done: string) => {
    setBusy(action)
    try {
      await task()
      toast.show('success', done)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setBusy(null)
      setIsRemoving(false)
      await invalidateAfter(queryClient, 'lineChanged')
    }
  }

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold text-text-primary">{recipient.name}</span>
          <span className="text-sm text-text-secondary">
            {audience.label} · {audience.hint}
          </span>
          {recipient.lastSentAt ? (
            <span className="text-xs text-text-secondary">ส่งล่าสุด {formatDateTime(recipient.lastSentAt)}</span>
          ) : null}
        </span>
        <Badge color={recipient.isConnected ? 'success' : 'warning'}>{recipient.isConnected ? 'เชื่อมแล้ว' : 'รอยืนยัน'}</Badge>
      </div>
      {recipient.lastError ? (
        <Alert tone="danger" title="ส่งครั้งล่าสุดไม่สำเร็จ">
          <p>{recipient.lastError}</p>
        </Alert>
      ) : null}
      {!recipient.isConnected ? (
        recipient.linkCode ? (
          <p className="rounded-xl bg-primary-light px-4 py-3 text-sm text-text-primary">
            เพิ่มบัญชี LINE ของร้านเป็นเพื่อนหรือเชิญเข้ากลุ่ม แล้วพิมพ์รหัส{' '}
            <span className="num select-all font-bold">{recipient.linkCode}</span> ในแชทนั้น รหัสใช้ได้ 24 ชั่วโมง
          </p>
        ) : (
          <p className="text-sm text-text-secondary">รหัสหมดอายุแล้ว ขอรหัสใหม่เพื่อเชื่อม</p>
        )
      ) : null}
      <div className="flex flex-wrap gap-1">
        {recipient.isConnected ? (
          <button
            type="button"
            className="row-action text-primary disabled:opacity-50"
            disabled={busy !== null || !isConfigured}
            onClick={() => void run('TEST', () => lineApi.sendTest(recipient._id), `ส่งข้อความทดสอบให้ ${recipient.name} แล้ว`)}
          >
            {busy === 'TEST' ? 'กำลังส่ง' : 'ส่งข้อความทดสอบ'}
          </button>
        ) : null}
        <button
          type="button"
          className="row-action text-primary disabled:opacity-50"
          disabled={busy !== null}
          onClick={() => void run('CODE', () => lineApi.renewCode(recipient._id), 'ได้รหัสใหม่แล้ว')}
        >
          {recipient.isConnected ? 'เชื่อมแชทอื่นแทน' : 'ขอรหัสใหม่'}
        </button>
        <button type="button" className="row-action text-danger" disabled={busy !== null} onClick={() => setIsRemoving(true)}>
          ลบผู้รับ
        </button>
      </div>
      <ConfirmDialog
        isOpen={isRemoving}
        title={`ลบ ${recipient.name}`}
        message="แชทนี้จะไม่ได้รับสรุปอีก เพิ่มกลับมาใหม่ได้ภายหลัง"
        confirmLabel="ลบผู้รับ"
        danger
        isLoading={busy === 'REMOVE'}
        onConfirm={() => void run('REMOVE', () => lineApi.removeRecipient(recipient._id), `ลบ ${recipient.name} แล้ว`)}
        onCancel={() => setIsRemoving(false)}
      />
    </li>
  )
}

function AddRecipientModal({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [audience, setAudience] = useState<LineAudience>('OWNER')
  const [isSaving, setIsSaving] = useState(false)

  const save = async () => {
    setIsSaving(true)
    try {
      await lineApi.addRecipient({ name: name.trim(), audience })
      await invalidateAfter(queryClient, 'lineChanged')
      onClose()
    } catch (error) {
      toast.show('error', getErrorMessage(error))
      setIsSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      isDirty={name.trim() !== ''}
      title="เพิ่มผู้รับใน LINE"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button onClick={() => void save()} isLoading={isSaving} disabled={!name.trim()}>
            ขอรหัสเชื่อม
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          id="line-name"
          label="ชื่อที่ใช้เรียกในระบบ"
          placeholder="เช่น กลุ่มจัดซื้อ"
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-text-primary">ใครอยู่ในแชทนี้</span>
          <ChipGroup
            label="ใครอยู่ในแชทนี้"
            options={(Object.keys(AUDIENCE_TEXT) as LineAudience[]).map((value) => ({ value, label: AUDIENCE_TEXT[value].label }))}
            value={audience}
            onChange={setAudience}
          />
          <p className="text-sm text-text-secondary">{AUDIENCE_TEXT[audience].hint}</p>
        </div>
      </div>
    </Modal>
  )
}
