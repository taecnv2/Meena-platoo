import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { stockCountsApi, type CountRound } from '@/api/endpoints/stockCounts'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { ErrorState } from '@/components/ErrorState'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { useSaveAction } from '@/hooks/useSaveAction'
import { RoundCard } from './components/RoundCard'
import { DEFAULT_TOP_COUNT, roundErrors, toPayload, toRoundForm, type RoundForm } from './countRoundForm'

const MAX_ROUNDS = 10

export function CountRoundsPage() {
  const { data, isFetching, error, refetch } = useQuery({ queryKey: ['stock-counts', 'rounds'], queryFn: stockCountsApi.rounds, staleTime: 0 })
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <PageHeader
        title="ตั้งรอบตรวจนับ"
        description="บอกว่าของกลุ่มไหนต้องนับทุกกี่วัน เมื่อถึงกำหนดระบบจะเตือนคนที่นับโซนนั้น ที่หน้าแรกและที่กระดิ่งตอนเช้า"
      />
      {/* Filled from the latest saved rounds, not from what an earlier visit left in the cache. */}
      {data && !isFetching ? <RoundsEditor saved={data.rounds} /> : error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <LoadingState />}
    </div>
  )
}

function RoundsEditor({ saved }: { saved: CountRound[] }) {
  const navigate = useNavigate()
  const [forms, setForms] = useState<RoundForm[]>(() => saved.map(toRoundForm))
  const [showErrors, setShowErrors] = useState(false)
  const { run: save, isSaving } = useSaveAction({
    action: () => stockCountsApi.saveRounds(forms.map(toPayload)),
    success: 'บันทึกรอบตรวจนับแล้ว',
    changed: ['countChanged'],
    onSuccess: () => navigate('/stock-counts'),
  })

  const add = () =>
    setForms((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}`,
        name: 'ของสำคัญ',
        everyDays: '2',
        scope: 'HIGH_VALUE',
        topCount: DEFAULT_TOP_COUNT,
        categoryIds: [],
        zoneIds: [],
      },
    ])
  const submit = () => {
    setShowErrors(true)
    if (forms.every((form) => Object.keys(roundErrors(form)).length === 0)) {
      void save()
    }
  }

  return (
    <>
      {forms.length === 0 ? (
        <Alert tone="warning" title="ไม่มีรอบตรวจนับ">
          <p>ถ้าบันทึกแบบนี้ ระบบจะไม่เตือนให้ใครนับสต๊อก</p>
        </Alert>
      ) : null}
      {forms.map((form) => (
        <RoundCard
          key={form.key}
          form={form}
          errors={showErrors ? roundErrors(form) : {}}
          onChange={(patch) => setForms((prev) => prev.map((row) => (row.key === form.key ? { ...row, ...patch } : row)))}
          onRemove={() => setForms((prev) => prev.filter((row) => row.key !== form.key))}
        />
      ))}
      <div className="flex flex-wrap gap-3">
        <Button onClick={submit} isLoading={isSaving}>
          บันทึกรอบตรวจนับ
        </Button>
        {forms.length < MAX_ROUNDS ? (
          <Button variant="secondary" onClick={add}>
            <Plus className="size-4" /> เพิ่มรอบ
          </Button>
        ) : null}
      </div>
    </>
  )
}
